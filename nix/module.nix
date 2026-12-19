self:
{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.services.keiko;
  system = pkgs.stdenv.hostPlatform.system;
  garage = "127.0.0.1:3900";
  localGarage = lib.any (instance: instance.garage.createLocally) (lib.attrValues cfg.instances);

  instanceOptions =
    { config, ... }:
    {
      options = {
        domain = lib.mkOption {
          type = lib.types.str;
          example = "keiko.example.org";
          description = ''
            Domain of the instance. Its nginx virtual host serves the web app at
            `/`, the server at `/api/` and, with a local Garage, files at
            `/files/`. TLS is up to the host: set `enableACME` and `forceSSL`
            on `services.nginx.virtualHosts.<domain>`.
          '';
        };

        url = lib.mkOption {
          type = lib.types.str;
          default = "https://${config.domain}";
          defaultText = lib.literalExpression ''"https://''${domain}"'';
          description = "Address people open Keiko at. Passkeys and OAuth callbacks belong to it.";
        };

        port = lib.mkOption {
          type = lib.types.port;
          default = 3000;
          description = "Loopback port of the server.";
        };

        package = lib.mkOption {
          type = lib.types.package;
          default = self.packages.${system}.server;
          defaultText = lib.literalExpression "keiko.packages.\${system}.server";
          description = "The server.";
        };

        webPackage = lib.mkOption {
          type = lib.types.package;
          default = self.packages.${system}.web;
          defaultText = lib.literalExpression "keiko.packages.\${system}.web";
          description = "The web app's static files.";
        };

        environmentFile = lib.mkOption {
          type = lib.types.path;
          example = "/run/secrets/keiko.env";
          description = ''
            Env file with the instance's secrets, kept out of the Nix store:
            `BETTER_AUTH_SECRET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`,
            and optionally `GOOGLE_CLIENT_ID`/`_SECRET`, `GITHUB_…`,
            `DISCORD_…`, `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
          '';
        };

        settings = lib.mkOption {
          type = lib.types.attrsOf lib.types.str;
          default = { };
          example = {
            FILES_MAX_SIZE = "104857600";
            REGISTRATION = "invite";
          };
          description = "More environment for the server, added to and overriding what the module sets.";
        };

        snapshots = lib.mkOption {
          type = lib.types.bool;
          default = true;
          description = ''
            Whether the server copies every library each hour to
            `/var/lib/<name>/snapshots`, consistent copies for the host's
            backups (a live SQLite file copied as it is can be torn).
          '';
        };

        nginx = lib.mkOption {
          type = lib.types.bool;
          default = true;
          description = "Whether to serve the instance on its domain with nginx.";
        };

        maxBodySize = lib.mkOption {
          type = lib.types.str;
          default = "210M";
          description = "Largest request nginx accepts: files up to 200 MB go through it.";
        };

        database.createLocally = lib.mkOption {
          type = lib.types.bool;
          default = true;
          description = ''
            Whether to create a local Postgres database and role named after the
            instance, reached by peer authentication. Otherwise set
            `DATABASE_URL` in the environment file.
          '';
        };

        garage.createLocally = lib.mkOption {
          type = lib.types.bool;
          default = true;
          description = ''
            Whether to store files in a single-node Garage on this host, in a
            bucket named after the instance, with the key from the environment
            file. Otherwise set the `S3_*` settings for another S3 service.
          '';
        };
      };
    };

  hardening = {
    CapabilityBoundingSet = "";
    LockPersonality = true;
    NoNewPrivileges = true;
    PrivateDevices = true;
    PrivateTmp = true;
    ProtectClock = true;
    ProtectControlGroups = true;
    ProtectHome = true;
    ProtectHostname = true;
    ProtectKernelLogs = true;
    ProtectKernelModules = true;
    ProtectKernelTunables = true;
    ProtectSystem = "strict";
    RestrictAddressFamilies = [
      "AF_INET"
      "AF_INET6"
      "AF_UNIX"
    ];
    RestrictNamespaces = true;
    RestrictRealtime = true;
    RestrictSUIDSGID = true;
    SystemCallArchitectures = "native";
    SystemCallFilter = [
      "@system-service"
      "~@privileged"
    ];
    UMask = "0077";
  };

  instances = lib.attrValues (
    lib.mapAttrs (name: instance: instance // { inherit name; }) cfg.instances
  );
  withDatabase = lib.filter (instance: instance.database.createLocally) instances;
  withNginx = lib.filter (instance: instance.nginx) instances;

  units =
    instance:
    let
      inherit (instance) name;
      dataDir = "/var/lib/${name}";
      bucket = "${name}-bucket";
      db = instance.database.createLocally;
      files = instance.garage.createLocally;
    in
    {
      ${name} = {
        description = "Keiko server (${instance.domain})";
        wantedBy = [ "multi-user.target" ];
        requires = lib.optional db "postgresql.target";
        wants = lib.optional files "${bucket}.service";
        after = [
          "network.target"
        ]
        ++ lib.optional db "postgresql.target"
        ++ lib.optional files "${bucket}.service";
        environment = {
          PORT = toString instance.port;
          APP_URL = instance.url;
          PUBLIC_URL = "${instance.url}/api";
          DATA_DIR = dataDir;
          VAPID_SUBJECT = instance.url;
        }
        // lib.optionalAttrs instance.snapshots { SNAPSHOT_DIR = "${dataDir}/snapshots"; }
        // lib.optionalAttrs db {
          DATABASE_URL = "postgres://${name}@localhost/${name}?host=/run/postgresql";
        }
        // lib.optionalAttrs files {
          S3_ENDPOINT = "http://${garage}";
          S3_PUBLIC_ENDPOINT = "${instance.url}/files";
          S3_REGION = "garage";
          S3_BUCKET = name;
        }
        // instance.settings;
        serviceConfig = hardening // {
          ExecStart = lib.getExe instance.package;
          User = name;
          Group = name;
          StateDirectory = name;
          StateDirectoryMode = "0700";
          EnvironmentFile = instance.environmentFile;
          Restart = "on-failure";
        };
      };
    }
    // lib.optionalAttrs files {
      ${bucket} = {
        description = "Garage bucket and key for ${name}";
        wants = [ "garage.service" ];
        after = [ "garage.service" ];
        path = [ config.services.garage.package ];
        script = ''
          read_env() {
            local value
            value=$(sed -n "s/^$1=//p" ${instance.environmentFile} | tail -n 1)
            value=''${value#[\"\']}
            printf '%s' "''${value%[\"\']}"
          }
          key_id=$(read_env S3_ACCESS_KEY_ID)
          secret=$(read_env S3_SECRET_ACCESS_KEY)
          if [ -z "$key_id" ] || [ -z "$secret" ]; then
            echo "${instance.environmentFile} has no S3_ACCESS_KEY_ID or S3_SECRET_ACCESS_KEY" >&2
            exit 1
          fi
          for _ in $(seq 30); do garage status >/dev/null 2>&1 && break; sleep 1; done
          garage key info "$key_id" >/dev/null 2>&1 ||
            garage key import --yes -n ${name} "$key_id" "$secret"
          garage bucket info ${name} >/dev/null 2>&1 || garage bucket create ${name}
          garage bucket allow --read --write --owner ${name} --key "$key_id"
        '';
        serviceConfig = {
          Type = "oneshot";
          RemainAfterExit = true;
          EnvironmentFile = cfg.garage.environmentFile;
          Restart = "on-failure";
          RestartSec = "10s";
        };
      };
    };

  virtualHost = instance: {
    root = instance.webPackage;
    extraConfig = "client_max_body_size ${instance.maxBodySize};";
    locations = {
      "/" = {
        tryFiles = "$uri /index.html";
        extraConfig = ''add_header Cache-Control "no-cache";'';
      };
      "/assets/".extraConfig = ''add_header Cache-Control "public, max-age=31536000, immutable";'';
      "/api/" = {
        proxyPass = "http://127.0.0.1:${toString instance.port}/";
        proxyWebsockets = true;
        recommendedProxySettings = true;
      };
      "~ ^/\\.well-known/oauth-" = {
        proxyPass = "http://127.0.0.1:${toString instance.port}";
        recommendedProxySettings = true;
      };
    }
    // lib.optionalAttrs instance.garage.createLocally {
      "/files/" = {
        proxyPass = "http://${garage}/";
        recommendedProxySettings = true;
      };
    };
  };
in
{
  options.services.keiko = {
    instances = lib.mkOption {
      type = lib.types.attrsOf (lib.types.submodule instanceOptions);
      default = { };
      example = lib.literalExpression ''
        {
          keiko = {
            domain = "keiko.example.org";
            environmentFile = "/run/secrets/keiko.env";
          };
        }
      '';
      description = ''
        Keiko instances. Each runs its own server, as the system user named
        after it, with its own state in `/var/lib/<name>`, Postgres database
        and Garage bucket.
      '';
    };

    garage.environmentFile = lib.mkOption {
      type = lib.types.nullOr lib.types.path;
      default = null;
      example = "/run/secrets/garage.env";
      description = ''
        Env file for the local Garage with `GARAGE_RPC_SECRET` (64 hex
        characters), needed when an instance creates its Garage locally.
      '';
    };
  };

  config = {
    assertions = [
      {
        assertion = lib.allUnique (map (instance: instance.port) instances);
        message = "services.keiko.instances: every instance needs its own port.";
      }
      {
        assertion = !localGarage || cfg.garage.environmentFile != null;
        message = "services.keiko.garage.environmentFile is needed for a local Garage.";
      }
    ];

    users.users = lib.listToAttrs (
      map (
        instance:
        lib.nameValuePair instance.name {
          isSystemUser = true;
          group = instance.name;
        }
      ) instances
    );
    users.groups = lib.listToAttrs (map (instance: lib.nameValuePair instance.name { }) instances);

    systemd.services = lib.mkMerge (
      map units instances
      ++ [
        (lib.mkIf localGarage {
          garage.serviceConfig.ExecStart = lib.mkForce "${lib.getExe config.services.garage.package} server --single-node";
        })
      ]
    );

    services.postgresql = lib.mkIf (withDatabase != [ ]) {
      enable = true;
      ensureDatabases = map (instance: instance.name) withDatabase;
      ensureUsers = map (instance: {
        inherit (instance) name;
        ensureDBOwnership = true;
      }) withDatabase;
    };

    services.nginx = lib.mkIf (withNginx != [ ]) {
      enable = true;
      virtualHosts = lib.listToAttrs (
        map (instance: lib.nameValuePair instance.domain (virtualHost instance)) withNginx
      );
    };

    services.garage = lib.mkIf localGarage {
      enable = true;
      package = lib.mkDefault pkgs.garage_2;
      environmentFile = cfg.garage.environmentFile;
      settings = {
        db_engine = lib.mkDefault "sqlite";
        replication_factor = lib.mkDefault 1;
        metadata_auto_snapshot_interval = lib.mkDefault "6h";
        rpc_bind_addr = lib.mkDefault "127.0.0.1:3901";
        rpc_public_addr = lib.mkDefault "127.0.0.1:3901";
        s3_api = {
          s3_region = lib.mkDefault "garage";
          api_bind_addr = lib.mkDefault garage;
        };
      };
    };
  };
}
