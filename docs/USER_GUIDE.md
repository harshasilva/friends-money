# FriendsPay User Guide

FriendsPay tracks money shared between registered users. Amounts are stored and shown in Sri Lankan rupees (LKR). A money assignment or settlement request is not treated as final until the other user accepts it.

## Sign in and account setup

1. Sign in with the username and password given to you.
2. On a first login, set a new username and password when the app asks. Complete this step before using the other pages.
3. Open **Account Details** from your profile card to change your display name, phone number, or password. Your login username cannot be changed from this page.

An administrator can create accounts from **Register New User**. Share the temporary credentials privately and ask the new user to change them at first login.

## Assign money

1. Open **Dashboard** and choose **Add Money Owed**.
2. Select one or more registered friends. The same amount and reason are assigned to each selected friend.
3. Enter the amount and reason. Proof photos are optional; up to three can be attached.
4. Save the assignment.

Each selected friend receives an in-app notification and a pending assignment to review. The assignment appears in the dashboard balances after acceptance. If rejected, the reason is shown to the person who created it.

## Review pending items

Open **Pending** to review assignments and settlement requests addressed to your account. Open proof photos before deciding. Accept to apply the item to balances; reject an item with a reason. After resolving the outstanding items, return to Dashboard.

## Settle a balance

Open **Settle Up** and choose a friend with an outstanding balance. Choose the amount and payment method; add proof photos if useful. The other account reviews the settlement request. The balance changes after acceptance. A settlement request can be made for either side of the balance, and an existing pending settlement for that friend must be resolved first.

## History and notifications

- **History** shows recorded assignments and accepted settlements. Open a transaction to view its details and any proof photos.
- **Notifications** shows messages relevant to your account. Use the available delete or clear action to remove messages from your list.
- Rejected items remain available in Pending with the rejection reason until cleared.

## Troubleshooting

### The site does not open

Start the app from the repository folder using `npm run dev`. Open `http://localhost:3000` on the same PC. Keep the terminal running.

### The mobile app says it is offline

The phone needs to reach the API running on the PC. Keep both devices on the same Wi-Fi, use the PC's Wi-Fi address in `API_BASE_URL`, and allow inbound TCP port `3001` through Windows Firewall for the local network. A development build using `127.0.0.1` works only with an emulator or USB port forwarding.

### Android says installation was canceled

Keep the phone unlocked and approve the installation prompt. Some Android builds require **Install via USB** in Developer options; alternatively, open the copied APK in the phone's Downloads app and approve installation there.

## Data and safety

Transactions and accounts are stored in the local SQLite database on the server computer. Use **Backup & Export** regularly and keep exported files private. Do not share passwords, temporary credentials, or database backups in public chats.
