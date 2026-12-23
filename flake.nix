{
  description = "Keiko";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";

  outputs =
    { self, nixpkgs, ... }:
    let
      inherit (nixpkgs) lib;
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];
      version = (lib.importJSON ./release/package.json).version;
      src = lib.fileset.toSource {
        root = ./.;
        fileset = lib.fileset.unions [
          ./package.json
          ./pnpm-lock.yaml
          ./pnpm-workspace.yaml
          ./tsconfig.json
          ./apps
          ./packages
          ./release
          ./scripts
        ];
      };
    in
    {
      nixosModules.default = import ./nix/module.nix self;

      checks = lib.genAttrs [ "x86_64-linux" "aarch64-linux" ] (system: {
        nixos = import ./nix/test.nix self nixpkgs.legacyPackages.${system};
      });

      packages = lib.genAttrs systems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          nodejs = pkgs.nodejs_24;
          pnpm = pkgs.pnpm_12;

          workspace =
            attrs:
            pkgs.stdenv.mkDerivation (
              attrs
              // {
                inherit version src;
                nativeBuildInputs = [
                  nodejs
                  pnpm
                  pkgs.pnpmConfigHook
                ]
                ++ attrs.nativeBuildInputs or [ ];
                pnpmDeps = pkgs.fetchPnpmDeps {
                  pname = "keiko";
                  inherit version src pnpm;
                  fetcherVersion = 5;
                  hash = "sha256-Twq52P+KflKTvfkAaAFJLZVotqGZl6hgwlDtdqC5TrE=";
                };
              }
            );
        in
        {
          server = workspace {
            pname = "keiko-server";
            nativeBuildInputs = [ pkgs.makeWrapper ];
            pnpmWorkspaces = [ "@keiko/server..." ];
            pnpmInstallFlags = [ "--prod" ];
            dontBuild = true;
            dontStrip = true;
            dontCheckForBrokenSymlinks = true;
            installPhase = ''
              runHook preInstall
              mkdir -p $out/lib/keiko
              cp -r package.json pnpm-workspace.yaml node_modules apps packages release $out/lib/keiko/
              makeWrapper ${lib.getExe nodejs} $out/bin/keiko-server \
                --chdir $out/lib/keiko \
                --add-flags --conditions=@keiko/source \
                --add-flags apps/server/src/main.ts
              runHook postInstall
            '';
            meta.mainProgram = "keiko-server";
          };

          web = workspace {
            pname = "keiko-web";
            pnpmWorkspaces = [ "@keiko/web..." ];
            buildPhase = ''
              runHook preBuild
              pnpm --filter @keiko/web build
              runHook postBuild
            '';
            installPhase = ''
              runHook preInstall
              cp -r apps/web/dist $out
              runHook postInstall
            '';
          };
        }
      );
    };
}
