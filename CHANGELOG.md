# Changelog

## 1.3.1

### Fixed

- Opening a project typed nothing and timed out: terminal tabs in their own frames never report that they connected, so the plugin now tries the send until the session takes it

## 1.3.0

### Changed

- Opening a project clears the screen after the cd, so the terminal shows only the prompt in the project folder; the host's login message goes too
- Every project opens the same way, typing the cd once the terminal connects

## 1.2.0

### Changed

- The Projects panel opens on your hosts, each with its project count; click one to see its projects, or All projects for every one
- The host search also finds a host by the name, folder or tags of a project on it
- A new project started inside a host is set to that host

## 1.1.0

### Added

- Group projects by host: the grouping button is now a menu with no grouping, by tag and by host

### Changed

- The group-by-tag switch became a "Group projects" setting; a view grouped by tag carries over

## 1.0.0

### Added

- Projects: a host, a folder, tags and an optional command, saved per user
- A Projects panel with search, a tag filter, a view grouped by tag and four sort orders
- Click a project to open a terminal on its host in the folder, then run its command
- Projects in the command palette, recently opened first
- Edit, disable and delete projects
- Brazilian Portuguese translation
