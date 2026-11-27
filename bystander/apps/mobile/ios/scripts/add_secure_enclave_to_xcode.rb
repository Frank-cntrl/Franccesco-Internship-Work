#!/usr/bin/env ruby
# One-shot: add SecureEnclave.{h,m} to the mobile target and link Security.framework.
# Idempotent — re-running is safe.

require 'xcodeproj'

PROJECT_PATH = File.expand_path('../mobile.xcodeproj', __dir__)
project = Xcodeproj::Project.open(PROJECT_PATH)
target  = project.targets.find { |t| t.name == 'mobile' } or abort 'mobile target not found'
group   = project.main_group['mobile'] or abort "'mobile' group not found in project"

%w[SecureEnclave.h SecureEnclave.m].each do |fname|
  path = "mobile/#{fname}"
  existing = group.files.find { |f| f.path == fname || f.path == path }
  file_ref = existing || group.new_reference(path)
  file_ref.name ||= fname
  if fname.end_with?('.m')
    already = target.source_build_phase.files.any? { |bf| bf.file_ref == file_ref }
    target.source_build_phase.add_file_reference(file_ref) unless already
  end
  puts "ok: #{fname}"
end

frameworks_group = project.frameworks_group
sec = frameworks_group.files.find { |f| f.path&.end_with?('Security.framework') }
unless sec
  sec = frameworks_group.new_reference('System/Library/Frameworks/Security.framework')
  sec.source_tree = 'SDKROOT'
  sec.name = 'Security.framework'
end
already_linked = target.frameworks_build_phase.files.any? { |bf| bf.file_ref == sec }
target.frameworks_build_phase.add_file_reference(sec) unless already_linked
puts 'ok: Security.framework linked'

project.save
puts 'project.pbxproj saved.'
