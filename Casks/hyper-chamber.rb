cask "hyper-chamber" do
  arch arm: "aarch64", intel: "x64"

  version "1.0.0"
  sha256 arm:   "2246ddd2ceb98abd0fa2a8d3d4701707eb9c6d286424ea333a2092df20ea2493",
         intel: "ca52f30bbbe45298b4c77a24a3d1d24f1db793195ce5dfb0090be4eb7f8849f4"

  url "https://github.com/squid-quarters/hyper-chamber/releases/download/v#{version}/Hyper-Chamber_#{version}_#{arch}.dmg"
  name "Hyper Chamber"
  desc "Fighting-game practice references with inputs, short replays, and notes"
  homepage "https://squid-quarters.github.io/hyper-chamber/"

  livecheck do
    url :url
    strategy :github_latest
  end

  conflicts_with cask: "hyper-chamber@beta"
  depends_on macos: :ventura

  app "Hyper Chamber.app"

  preflight_steps do
    run "/usr/bin/sw_vers",
        args:        ["-productVersion"],
        env:         { "SYSTEM_VERSION_COMPAT" => "0" },
        stdout_path: "hyper-chamber-macos-version"
    run "/usr/bin/awk",
        args:       ["-F.", <<~AWK],
          NF >= 2 && $1 ~ /^[0-9]+$/ && $2 ~ /^[0-9]+$/ && ($1 > 13 || ($1 == 13 && $2 >= 5)) { supported = 1 }
          END {
            if (!supported) {
              print "Hyper Chamber requires macOS 13.5 or later." > "/dev/stderr"
              exit 1
            }
          }
        AWK
        stdin_path: "hyper-chamber-macos-version"
    remove "hyper-chamber-macos-version"
  end

  caveats <<~EOS
    Hyper Chamber requires macOS 13.5 or later.
    This app is ad-hoc signed and has not been notarized by Apple.
    macOS may ask you to approve opening it in System Settings > Privacy & Security.
    Your library and practice notes are kept when you uninstall this cask.
  EOS
end
