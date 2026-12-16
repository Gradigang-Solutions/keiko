self: pkgs:
pkgs.testers.runNixOSTest {
  name = "keiko";
  nodes.machine = {
    imports = [ self.nixosModules.default ];
    virtualisation.memorySize = 2048;
    environment.etc = {
      "keiko/keiko.env".text = ''
        BETTER_AUTH_SECRET=test-secret-test-secret-test-secret
        S3_ACCESS_KEY_ID=GK0123456789abcdef01234567
        S3_SECRET_ACCESS_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
      '';
      "keiko/garage.env".text = ''
        GARAGE_RPC_SECRET=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
      '';
    };
    services.keiko = {
      garage.environmentFile = "/etc/keiko/garage.env";
      instances.keiko = {
        domain = "keiko.test";
        url = "http://keiko.test";
        environmentFile = "/etc/keiko/keiko.env";
      };
    };
    networking.hosts."127.0.0.1" = [ "keiko.test" ];
  };
  testScript = ''
    machine.wait_for_unit("keiko-bucket.service")
    machine.wait_for_unit("keiko.service")
    machine.wait_for_unit("nginx.service")
    machine.wait_until_succeeds("curl -fs http://keiko.test/api/health", timeout=120)
    machine.succeed("curl -fs http://keiko.test/ | grep -q '<title>'")
    machine.succeed("curl -fs http://keiko.test/some/route | grep -q '<title>'")
    machine.succeed("test -d /var/lib/keiko/libraries")
  '';
}
