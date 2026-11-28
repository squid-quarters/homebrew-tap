require "open3"

CASES = {
  ""        => false,
  "12.7.6"  => false,
  "13.0"    => false,
  "13.4.9"  => false,
  "13.5"    => true,
  "13.5.0"  => true,
  "13.6.1"  => true,
  "14.0"    => true,
  "26.1"    => true,
  "invalid" => false,
}.freeze

ARGV.each do |path|
  source = File.read(path)
  guard = source.split("<<~AWK],\n", 2)[1]&.split(/^ *AWK$/, 2)&.first
  abort "Missing macOS floor guard in #{path}" unless guard

  CASES.each do |version, allowed|
    out, err, status = Open3.capture3("/usr/bin/awk", "-F.", guard, stdin_data: "#{version}\n")
    abort "#{path}: unexpected decision for #{version.inspect}: #{out}#{err}" unless status.success? == allowed
    next if allowed || err.include?("requires macOS 13.5 or later")

    abort "#{path}: missing minimum-version message"
  end
  puts "macOS preflight boundary verified for #{path}"
end
