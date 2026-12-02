Project Manager keeps a list of your projects, each a host, a folder and an optional command. Click one and a terminal opens on that host, already in the folder, with the command running.

## Turn it on

1. Install Project Manager from the Plugins tab.
2. Make sure the SSH Terminal plugin is on. Project Manager opens its terminals through it.
3. Open Projects from the sidebar.

## Use it

The panel opens on your SSH hosts, each with how many projects it has, and All projects at the top. The search there finds a host by its name or address, or by the name, folder or tags of a project on it. Click a host to see its projects, or All projects to see every one; the back button returns to the hosts.

Press New project. Inside a host, the new project starts on that host. Pick a host, enter the folder and, if you like, tags and a command such as `claude` or `npm run dev`, then press Save.

- **Folder:** an absolute path like `/home/dev/repos/app`, or one under your home folder like `~/repos/app`.
- **Tags:** separated by commas. Use them to filter and group the list.
- **Command:** one line. It runs in the folder once the terminal connects.

Click a project to open it. Each click opens a new terminal tab. You can also open the command palette and type the project's name; the palette lists recently opened projects first.

At the top of the panel you can search by name, folder, host or tag, filter by tag (a project shows when it has any of the tags you picked, and No tags picks projects without one), show one list or group it by tag or by host, and change the sort order. The sort and the grouping are saved for you.

Hover a project to edit, disable or delete it. Disabled projects leave the list and the palette until you show them with the eye button and enable them again. Deleting a project never touches the folder on the host.

## How the folder and command are sent

Project Manager opens the tab, waits for its connection and types `cd <folder> && clear && <command>` as one line, so the command only runs in the right folder and the screen ends up clear, with the prompt already in the folder. The clear also removes the host's login message. If the terminal doesn't connect within 20 seconds, nothing is typed and a message says so.

The `cd` is for POSIX shells such as bash and zsh.

Each person sees only their own projects. Removing a host removes its projects.
