Pod::Spec.new do |s|
  s.name           = 'WebosSsh'
  s.version        = '1.0.0'
  s.summary        = 'SSH/SFTP engine for LG webOS TVs in Developer Mode'
  s.author         = 'za7ef'
  s.homepage       = 'https://github.com/za7ef/webos-dev'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '*.swift'
  s.vendored_frameworks = 'Webosdev.xcframework'
  s.frameworks     = 'Security', 'SystemConfiguration'
  s.libraries      = 'resolv'
end
