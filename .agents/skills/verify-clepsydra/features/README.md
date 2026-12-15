# Feature map

One file per user-facing feature of the Clepsydra panel. Each says how a user reaches it, how to drive it with `drive.mjs`, and what proves it works.

| Feature | File | Entry points |
| --- | --- | --- |
| Login | [login.md](login.md) | `#/login`, any route while logged out |
| App shell | [shell.md](shell.md) | Sidebar, collapse handle, header theme and language menus |
| Quota | [quota.md](quota.md) | Sidebar "Quota Management", `#/quota` |
| Auth files | [auth-files.md](auth-files.md) | Sidebar "Auth Files", `#/auth-files` |
| Routing | [routing.md](routing.md) | Sidebar "Routing", `#/routing` |
| Dashboard | [dashboard.md](dashboard.md) | Sidebar "Dashboard", `#/`, `#/dashboard` |
| System | [system.md](system.md) | Sidebar "System Information", `#/system` |
| Config panel | [config.md](config.md) | Sidebar "Config Panel", `#/config` |

A proof covers every entry point its feature lists.
