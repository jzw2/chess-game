{
  description = "Development environment for a browser-based TypeScript chess game";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs =
    {
      self,
      nixpkgs,
      flake-utils,
    }:
    flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = import nixpkgs {
          inherit system;
        };
      in
      {
        formatter = pkgs.nixfmt;

        devShells.default = pkgs.mkShell {
          packages = with pkgs; [
            git
            nodejs_22
            nixfmt
          ];

          shellHook = ''
            echo "Chess game development shell"
            echo "Node: $(node --version)"
            echo "npm:  $(npm --version)"
          '';
        };
      }
    );
}
