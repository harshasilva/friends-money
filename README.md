# FriendsPay

FriendsPay uses the Next.js App Router to serve its web shell, with the existing client interface and a separate Node.js SQLite API process.

## Documentation

- [User guide](docs/USER_GUIDE.md): account setup, money assignments, pending reviews, settlements, history, notifications, and backups.
- [Developer guide](docs/DEVELOPMENT.md): project structure, local setup, API/database notes, web and mobile commands, and common fixes.
- [Flutter Android guide](mobile_flutter/README.md): install and build the native Android client.

## Run locally

```sh
npm install
npm run dev
```

Next.js serves the app on `http://localhost:3000`. The SQLite API runs on port `3001` and Next.js proxies `/api/*` and the existing static app assets to it.

For production, run `npm run build` and then `npm start` on a Node.js host with access to `friends_money.db`.
