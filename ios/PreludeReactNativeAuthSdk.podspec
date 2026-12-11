require 'fileutils'
require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'PreludeReactNativeAuthSdk'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = <<-DESC
    #{package['description']} Ships as an Expo module; the JS surface is
    exposed via the `@prelude.so/react-native-auth-sdk` npm package.
  DESC
  s.license        = package['license']
  s.author         = package['author']
  s.homepage       = package['homepage']
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.7'
  s.source         = { git: 'https://github.com/prelude-so/react-native-auth-sdk.git', tag: "v#{s.version}" }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  # PreludeAuth, PreludeAuthSocial and the signals SDK (Prelude) are
  # vendored at install time by `scripts/postinstall.js` into
  # `ios/sdk/`. All trees merge into this one module.
  #
  # Source globs are kept narrow so a `tmp/` directory left behind by
  # a failed postinstall (with `Tests/*.swift`) never reaches the build.
  sources = [
    '*.swift',
    'sdk/PreludeAuth/**/*.swift',
    'sdk/PreludeAuthSocial/**/*.swift',
  ]

  # An app that also installs a Prelude React Native signals package
  # already has the signals SDK. Use that copy: a second PreludeCore
  # would not link.
  signals_pods = {
    '@prelude.so/react-native-sdk' => 'PreludeReactNativeSdk',
    '@prelude.so/react-native-sdk-standalone' => 'PreludeReactNativeSdkStandalone',
  }
  # Only a package the app itself depends on is autolinked. One that
  # merely resolves (hoisted in a workspace, or a transitive
  # dependency) has no pod in the Podfile. The Podfile cannot be asked:
  # Expo evaluates this file while the Podfile is still loading.
  find_signals_package = <<~JS
    const fs = require("fs");
    const path = require("path");
    const [root, ...names] = process.argv.slice(1);
    let dir = root;
    let app = {};
    for (;;) {
      const file = path.join(dir, "package.json");
      if (fs.existsSync(file)) { app = require(file); break; }
      const up = path.dirname(dir);
      if (up === dir) break;
      dir = up;
    }
    const deps = { ...app.dependencies, ...app.devDependencies };
    for (const name of names) {
      if (!deps[name]) continue;
      try {
        const pkg = require(require.resolve(name + "/package.json", { paths: [root] }));
        console.log(name + " " + pkg.version);
        break;
      } catch {}
    }
  JS
  installed_name, installed_version = IO.popen(
    ['node', '-e', find_signals_package, Pod::Config.instance.installation_root.to_s, *signals_pods.keys],
    err: File::NULL, &:read
  ).split
  signals_pod = signals_pods[installed_name]

  if signals_pod
    s.dependency signals_pod
    # The 1.x packages ship the signals SDK as the `PreludeSignals`
    # module, which the adapter imports by itself. The 0.x packages
    # compile it into their own pod module: re-export that module so
    # the adapter sees the same types.
    if installed_version.to_s.start_with?('0.')
      shim_dir = File.join(__dir__, 'sdk', 'SignalsModule')
      FileUtils.mkdir_p(shim_dir)
      File.write(File.join(shim_dir, 'SignalsModule.swift'), "@_exported import #{signals_pod}\n")
      sources << 'sdk/SignalsModule/*.swift'
    end
  else
    sources << 'sdk/Prelude/**/*.swift'
    s.vendored_frameworks = 'sdk/core/PreludeCore.xcframework'
  end

  s.source_files = sources
  s.exclude_files = [
    'sdk/**/Tests/**/*.swift',
    'sdk/tmp/**/*.swift',
  ]

  s.resource_bundles = {
    'PreludeReactNativeAuthSdk_privacy' => [
      'PrivacyInfo.xcprivacy',
    ],
  }

end
