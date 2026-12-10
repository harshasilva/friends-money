import 'dart:convert';
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import 'friends_pay_controller.dart';
import 'ui_helpers.dart';

const _ink = Color(0xFF17243A);
const _muted = Color(0xFF77849A);
const _purple = Color(0xFF6558F5);
const _green = Color(0xFF12B981);
const _red = Color(0xFFEB5260);

String _money(num amount) => amount.abs().toStringAsFixed(2);
String _friendName(Map<String, dynamic> friend) =>
    (friend['name'] ?? friend['displayName'] ?? friend['username'] ?? 'Friend')
        .toString();
String _friendId(Map<String, dynamic> friend) =>
    (friend['id'] ?? '').toString();
Map<String, dynamic>? _findFriend(
    List<Map<String, dynamic>> friends, dynamic id) {
  for (final friend in friends) {
    if (_friendId(friend) == id?.toString()) return friend;
  }
  return null;
}

String _dateText(dynamic value) {
  final parsed = DateTime.tryParse((value ?? '').toString());
  if (parsed == null) return '';
  return '${parsed.day}/${parsed.month}/${parsed.year}';
}

class LoginPage extends StatefulWidget {
  const LoginPage({required this.controller, super.key});
  final FriendsPayController controller;

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _form = GlobalKey<FormState>();
  final _username = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  bool _showPassword = false;
  String? _error;

  @override
  void dispose() {
    _username.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.controller.login(_username.text, _password.text);
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Form(
                    key: _form,
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Icon(Icons.account_balance_wallet_rounded,
                              size: 48, color: _purple),
                          const SizedBox(height: 12),
                          const Text('FriendsPay',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                  fontSize: 28,
                                  fontWeight: FontWeight.w900,
                                  color: _ink)),
                          const SizedBox(height: 6),
                          const Text('Sign in to manage shared money',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: _muted)),
                          const SizedBox(height: 28),
                          TextFormField(
                            controller: _username,
                            textInputAction: TextInputAction.next,
                            autofillHints: const [AutofillHints.username],
                            decoration: const InputDecoration(
                                labelText: 'Username',
                                prefixIcon: Icon(Icons.person_outline)),
                            validator: (value) =>
                                (value == null || value.trim().isEmpty)
                                    ? 'Enter your username'
                                    : null,
                          ),
                          const SizedBox(height: 14),
                          TextFormField(
                            controller: _password,
                            obscureText: !_showPassword,
                            textInputAction: TextInputAction.done,
                            autofillHints: const [AutofillHints.password],
                            onFieldSubmitted: (_) => _submit(),
                            decoration: InputDecoration(
                              labelText: 'Password',
                              prefixIcon: const Icon(Icons.lock_outline),
                              suffixIcon: IconButton(
                                onPressed: () => setState(
                                    () => _showPassword = !_showPassword),
                                icon: Icon(_showPassword
                                    ? Icons.visibility_off_outlined
                                    : Icons.visibility_outlined),
                              ),
                            ),
                            validator: (value) =>
                                (value == null || value.isEmpty)
                                    ? 'Enter your password'
                                    : null,
                          ),
                          if (_error != null) ...[
                            const SizedBox(height: 12),
                            Text(_error!,
                                style: const TextStyle(
                                    color: _red, fontWeight: FontWeight.w600)),
                          ],
                          const SizedBox(height: 20),
                          FilledButton.icon(
                            onPressed: _busy ? null : _submit,
                            icon: _busy
                                ? const SizedBox.square(
                                    dimension: 18,
                                    child: CircularProgressIndicator(
                                        strokeWidth: 2, color: Colors.white))
                                : const Icon(Icons.login_rounded),
                            label: Text(_busy ? 'Signing in…' : 'Sign In'),
                          ),
                        ]),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
}

class FirstLoginPage extends StatefulWidget {
  const FirstLoginPage({required this.controller, super.key});
  final FriendsPayController controller;

  @override
  State<FirstLoginPage> createState() => _FirstLoginPageState();
}

class _FirstLoginPageState extends State<FirstLoginPage> {
  final _form = GlobalKey<FormState>();
  late final _username = TextEditingController(
      text: widget.controller.user?['username']?.toString() ?? '');
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _username.dispose();
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.controller
          .changeFirstLoginCredentials(_username.text, _password.text);
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
        canPop: false,
        child: Scaffold(
          appBar: AppBar(title: const Text('Secure your account')),
          body: ListView(padding: const EdgeInsets.all(20), children: [
            const Icon(Icons.shield_outlined, color: _purple, size: 48),
            const SizedBox(height: 12),
            const Text('Change your temporary login',
                style: TextStyle(
                    fontSize: 23, fontWeight: FontWeight.w900, color: _ink)),
            const SizedBox(height: 8),
            const Text(
                'You need to choose a new username and password before opening the app.',
                style: TextStyle(color: _muted)),
            const SizedBox(height: 22),
            Form(
                key: _form,
                child: Column(children: [
                  TextFormField(
                      controller: _username,
                      decoration:
                          const InputDecoration(labelText: 'New username'),
                      validator: (v) => v == null || v.trim().length < 3
                          ? 'Use at least 3 characters'
                          : null),
                  const SizedBox(height: 12),
                  TextFormField(
                      controller: _password,
                      obscureText: true,
                      decoration:
                          const InputDecoration(labelText: 'New password'),
                      validator: (v) => v == null || v.length < 4
                          ? 'Use at least 4 characters'
                          : null),
                  const SizedBox(height: 12),
                  TextFormField(
                      controller: _confirm,
                      obscureText: true,
                      decoration: const InputDecoration(
                          labelText: 'Confirm new password'),
                      validator: (v) => v != _password.text
                          ? 'Passwords do not match'
                          : null),
                ])),
            if (_error != null)
              Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text(_error!, style: const TextStyle(color: _red))),
            const SizedBox(height: 20),
            FilledButton(
                onPressed: _busy ? null : _submit,
                child: Text(_busy ? 'Saving…' : 'Save and continue')),
          ]),
        ),
      );
}

class DashboardPage extends StatelessWidget {
  const DashboardPage(
      {required this.controller, required this.onNavigate, super.key});
  final FriendsPayController controller;
  final ValueChanged<String> onNavigate;

  @override
  Widget build(BuildContext context) {
    final owed = controller.totalOwedToMe;
    final owing = controller.totalIOwe;
    final active = controller.activeFriends;
    final name = (controller.user?['displayName'] ??
            controller.user?['username'] ??
            'there')
        .toString();
    return RefreshIndicator(
      onRefresh: controller.refresh,
      child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 100),
          children: [
            Text('Hello, $name',
                style: const TextStyle(
                    color: _muted, fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            const Text('Your money overview',
                style: TextStyle(
                    color: _ink, fontSize: 24, fontWeight: FontWeight.w900)),
            const SizedBox(height: 18),
            Row(children: [
              Expanded(
                  child: _SummaryCard(
                      title: 'Friends owe you',
                      amount: owed,
                      color: _green,
                      icon: Icons.favorite_rounded)),
              const SizedBox(width: 12),
              Expanded(
                  child: _SummaryCard(
                      title: 'You owe friends',
                      amount: owing,
                      color: _red,
                      icon: Icons.payments_rounded)),
            ]),
            const SizedBox(height: 12),
            _NetCard(amount: owed - owing),
            const SizedBox(height: 20),
            Row(children: [
              const Expanded(
                  child: Text('Outstanding balances',
                      style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: _ink))),
              Text('${active.length} friends',
                  style: const TextStyle(color: _muted)),
            ]),
            const SizedBox(height: 10),
            if (active.isEmpty)
              const _EmptyCard(
                  icon: Icons.celebration_rounded,
                  title: 'All settled up',
                  message: 'Your accepted balances will appear here.')
            else
              ...active.map((friend) => _FriendBalanceTile(
                    friend: friend,
                    balance: controller.balanceFor(_friendId(friend)),
                    pending: controller.hasPendingSettlement(_friendId(friend)),
                    onSettle: () =>
                        showSettlementSheet(context, controller, friend),
                  )),
            const SizedBox(height: 20),
            Row(children: [
              const Expanded(
                  child: Text('Recent activity',
                      style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: _ink))),
              TextButton(
                  onPressed: () => onNavigate('history'),
                  child: const Text('See history')),
            ]),
            const SizedBox(height: 4),
            if (controller.transactions.isEmpty)
              const _EmptyCard(
                  icon: Icons.receipt_long_outlined,
                  title: 'No transactions yet',
                  message: 'Use Assign money to record a shared balance.')
            else
              ...controller.transactions.reversed
                  .take(4)
                  .map((tx) => _TransactionTile(
                        transaction: tx,
                        friend: _findFriend(controller.friends, tx['friendId']),
                        onTap: () => showTransactionDetails(context, tx),
                      )),
          ]),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard(
      {required this.title,
      required this.amount,
      required this.color,
      required this.icon});
  final String title;
  final double amount;
  final Color color;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(15),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(icon, color: color, size: 23),
            const SizedBox(height: 12),
            FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text('LKR ${_money(amount)}',
                    style: TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.w900,
                        color: color))),
            const SizedBox(height: 4),
            Text(title,
                maxLines: 2,
                style: const TextStyle(
                    color: _muted, fontSize: 12, fontWeight: FontWeight.w600)),
          ]),
        ),
      );
}

class _NetCard extends StatelessWidget {
  const _NetCard({required this.amount});
  final double amount;
  @override
  Widget build(BuildContext context) => Card(
        color: const Color(0xFFEDEBFF),
        child: Padding(
          padding: const EdgeInsets.all(17),
          child: Row(children: [
            const CircleAvatar(
                backgroundColor: Colors.white,
                child: Icon(Icons.show_chart_rounded, color: _purple)),
            const SizedBox(width: 13),
            Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                  const Text('Net balance',
                      style: TextStyle(
                          color: _muted, fontWeight: FontWeight.w600)),
                  Text('LKR ${amount < 0 ? '-' : '+'}${_money(amount)}',
                      style: const TextStyle(
                          color: _purple,
                          fontSize: 20,
                          fontWeight: FontWeight.w900)),
                ])),
          ]),
        ),
      );
}

class _FriendBalanceTile extends StatelessWidget {
  const _FriendBalanceTile(
      {required this.friend,
      required this.balance,
      required this.pending,
      required this.onSettle});
  final Map<String, dynamic> friend;
  final double balance;
  final bool pending;
  final VoidCallback onSettle;
  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.only(top: 8),
        child: ListTile(
          leading: _Avatar(name: _friendName(friend)),
          title: Text(_friendName(friend),
              style: const TextStyle(fontWeight: FontWeight.w800, color: _ink)),
          subtitle: Text(balance > 0 ? 'Friend owes you' : 'You owe friend',
              style: const TextStyle(color: _muted)),
          trailing: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text('LKR ${_money(balance)}',
                    style: TextStyle(
                        color: balance > 0 ? _green : _red,
                        fontWeight: FontWeight.w900)),
                Text(pending ? 'Pending' : 'Settle',
                    style: TextStyle(
                        color: pending ? _muted : _purple,
                        fontSize: 12,
                        fontWeight: FontWeight.w700)),
              ]),
          onTap: pending ? null : onSettle,
        ),
      );
}

class PendingPage extends StatelessWidget {
  const PendingPage(
      {required this.controller, required this.onFinished, super.key});
  final FriendsPayController controller;
  final VoidCallback onFinished;

  Future<void> _respond(
      BuildContext context, Map<String, dynamic> tx, String decision) async {
    String reason = '';
    if (decision == 'rejected') {
      final result = await showDialog<String>(
        context: context,
        builder: (context) => _ReasonDialog(),
      );
      if (result == null || result.trim().isEmpty) return;
      reason = result;
    }
    try {
      await controller.respondToPending(tx['id'].toString(), decision,
          reason: reason);
      if (context.mounted) {
        showMessage(
            context,
            decision == 'accepted'
                ? 'Accepted. The balance is now on your dashboard.'
                : 'Rejected. The reason was sent to the other user.');
        onFinished();
      }
    } catch (error) {
      if (context.mounted) {
        showMessage(context, error.toString(), isError: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = controller.pendingItems;
    return RefreshIndicator(
      onRefresh: controller.refresh,
      child: ListView(padding: const EdgeInsets.all(16), children: [
        const Text(
            'Review incoming transactions here. Pending amounts do not affect balances until accepted.',
            style: TextStyle(color: _muted)),
        const SizedBox(height: 16),
        if (items.isEmpty)
          const _EmptyCard(
              icon: Icons.hourglass_empty_rounded,
              title: 'No pending messages',
              message:
                  'New assignments and settlement requests will appear here.'),
        ...items.map((tx) {
          final friend = _findFriend(controller.friends, tx['friendId']);
          final incoming = tx['approvalStatus'] == 'pending' &&
              tx['approvalUserId'] == controller.userId &&
              tx['creatorUserId'] != controller.userId;
          final rejected = tx['approvalStatus'] == 'rejected';
          final status = rejected
              ? 'Rejected'
              : incoming
                  ? 'Needs your review'
                  : 'Waiting for the other user';
          return Card(
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(17),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(children: [
                      Expanded(
                          child: Text(_friendName(friend ?? {'name': 'Friend'}),
                              style: const TextStyle(
                                  color: _ink,
                                  fontWeight: FontWeight.w800,
                                  fontSize: 16))),
                      _StatusPill(
                          label: status,
                          color: rejected
                              ? _red
                              : incoming
                                  ? _purple
                                  : const Color(0xFFDA9822)),
                    ]),
                    const SizedBox(height: 10),
                    Text('LKR ${_money((tx['amount'] as num?) ?? 0)}',
                        style: const TextStyle(
                            color: _ink,
                            fontSize: 22,
                            fontWeight: FontWeight.w900)),
                    const SizedBox(height: 3),
                    Text((tx['desc'] ?? 'Money assignment').toString(),
                        style: const TextStyle(color: _muted)),
                    if ((tx['date'] ?? '').toString().isNotEmpty)
                      Padding(
                          padding: const EdgeInsets.only(top: 7),
                          child: Text(_dateText(tx['date']),
                              style: const TextStyle(
                                  color: _muted, fontSize: 12))),
                    if (rejected) ...[
                      const SizedBox(height: 12),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                            color: const Color(0xFFFFF0F1),
                            borderRadius: BorderRadius.circular(12)),
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text('Reason for rejection',
                                  style: TextStyle(
                                      color: _red,
                                      fontWeight: FontWeight.w800)),
                              const SizedBox(height: 4),
                              Text((tx['rejectionReason'] ??
                                      'No reason provided')
                                  .toString()),
                              Align(
                                  alignment: Alignment.centerRight,
                                  child: TextButton(
                                      onPressed: () async {
                                        try {
                                          await controller.clearRejection(
                                              tx['id'].toString());
                                          if (context.mounted) {
                                            showMessage(context,
                                                'Rejection message cleared.');
                                            onFinished();
                                          }
                                        } catch (error) {
                                          if (context.mounted) {
                                            showMessage(
                                                context, error.toString(),
                                                isError: true);
                                          }
                                        }
                                      },
                                      child: const Text('Clear message'))),
                            ]),
                      ),
                    ],
                    if (tx['proofImages'] is List &&
                        (tx['proofImages'] as List).isNotEmpty) ...[
                      const SizedBox(height: 12),
                      _ProofGallery(
                          images:
                              List<dynamic>.from(tx['proofImages'] as List)),
                    ],
                    if (incoming) ...[
                      const SizedBox(height: 16),
                      Row(children: [
                        Expanded(
                            child: FilledButton.icon(
                                onPressed: () =>
                                    _respond(context, tx, 'accepted'),
                                icon: const Icon(Icons.check_rounded),
                                label: const Text('Accept'))),
                        const SizedBox(width: 10),
                        Expanded(
                            child: OutlinedButton.icon(
                                onPressed: () =>
                                    _respond(context, tx, 'rejected'),
                                icon: const Icon(Icons.close_rounded),
                                label: const Text('Reject'),
                                style: OutlinedButton.styleFrom(
                                    foregroundColor: _red))),
                      ]),
                    ] else if (!rejected) ...[
                      const SizedBox(height: 10),
                      const Text(
                          'The other user must accept or reject this request.',
                          style: TextStyle(color: _muted, fontSize: 12)),
                    ],
                  ]),
            ),
          );
        }),
      ]),
    );
  }
}

class SettlePage extends StatelessWidget {
  const SettlePage({required this.controller, super.key});
  final FriendsPayController controller;
  @override
  Widget build(BuildContext context) {
    final friends = controller.activeFriends;
    return RefreshIndicator(
      onRefresh: controller.refresh,
      child: ListView(padding: const EdgeInsets.all(16), children: [
        const Text(
            'Send a settlement request for either side of a balance. It changes the balance only after the other user accepts.',
            style: TextStyle(color: _muted)),
        const SizedBox(height: 16),
        if (friends.isEmpty)
          const _EmptyCard(
              icon: Icons.check_circle_outline,
              title: 'Nothing to settle',
              message: 'There are no outstanding balances right now.'),
        ...friends.map((friend) {
          final balance = controller.balanceFor(_friendId(friend));
          final isRequest = balance > 0;
          final pending = controller.hasPendingSettlement(_friendId(friend));
          return Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: Padding(
                padding: const EdgeInsets.all(15),
                child: Row(children: [
                  _Avatar(name: _friendName(friend)),
                  const SizedBox(width: 12),
                  Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                        Text(_friendName(friend),
                            style: const TextStyle(
                                fontWeight: FontWeight.w800, color: _ink)),
                        Text(isRequest ? 'Friend owes you' : 'You owe friend',
                            style:
                                const TextStyle(color: _muted, fontSize: 12)),
                        Text('LKR ${_money(balance)}',
                            style: TextStyle(
                                color: isRequest ? _green : _red,
                                fontWeight: FontWeight.w900,
                                fontSize: 17)),
                      ])),
                  if (pending)
                    const _StatusPill(label: 'Pending', color: _purple)
                  else
                    FilledButton(
                        onPressed: () =>
                            showSettlementSheet(context, controller, friend),
                        child: const Text('Settle')),
                ])),
          );
        }),
      ]),
    );
  }
}

class HistoryPage extends StatelessWidget {
  const HistoryPage({required this.controller, super.key});
  final FriendsPayController controller;
  @override
  Widget build(BuildContext context) {
    final rows = controller.transactions.reversed.toList();
    return RefreshIndicator(
      onRefresh: controller.refresh,
      child: ListView(padding: const EdgeInsets.all(16), children: [
        Text('${rows.length} transaction${rows.length == 1 ? '' : 's'}',
            style: const TextStyle(color: _muted)),
        const SizedBox(height: 12),
        if (rows.isEmpty)
          const _EmptyCard(
              icon: Icons.receipt_long_outlined,
              title: 'History is empty',
              message: 'Your assignments and settlements will show here.'),
        ...rows.map((tx) {
          final friend = _findFriend(controller.friends, tx['friendId']);
          return _TransactionTile(
            transaction: tx,
            friend: friend,
            onTap: () => showTransactionDetails(context, tx, friend: friend),
          );
        }),
      ]),
    );
  }
}

class NotificationsPage extends StatelessWidget {
  const NotificationsPage({required this.controller, super.key});
  final FriendsPayController controller;
  @override
  Widget build(BuildContext context) {
    final rows = controller.notifications.reversed.toList();
    return RefreshIndicator(
      onRefresh: controller.refresh,
      child: ListView(padding: const EdgeInsets.all(16), children: [
        Text('${rows.length} notification${rows.length == 1 ? '' : 's'}',
            style: const TextStyle(color: _muted)),
        const SizedBox(height: 12),
        if (rows.isEmpty)
          const _EmptyCard(
              icon: Icons.notifications_none_rounded,
              title: 'No notifications',
              message: 'Messages sent to your account will appear here.'),
        ...rows.map((notification) => Card(
              margin: const EdgeInsets.only(bottom: 10),
              child: Padding(
                  padding: const EdgeInsets.all(15),
                  child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const CircleAvatar(
                            backgroundColor: Color(0xFFEDEBFF),
                            child: Icon(Icons.notifications_active_outlined,
                                color: _purple)),
                        const SizedBox(width: 12),
                        Expanded(
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                              Text(
                                  (notification['friendName'] ?? 'FriendsPay')
                                      .toString(),
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w800,
                                      color: _ink)),
                              const SizedBox(height: 4),
                              Text(
                                  (notification['message'] ??
                                          notification['desc'] ??
                                          '')
                                      .toString(),
                                  style: const TextStyle(
                                      color: _muted, height: 1.35)),
                              const SizedBox(height: 6),
                              Text(_dateText(notification['date']),
                                  style: const TextStyle(
                                      color: _muted, fontSize: 11)),
                            ])),
                        IconButton(
                          tooltip: 'Delete notification',
                          onPressed: () async {
                            try {
                              await controller.removeNotification(
                                  notification['id'].toString());
                              if (context.mounted) {
                                showMessage(context, 'Notification deleted.');
                              }
                            } catch (error) {
                              if (context.mounted) {
                                showMessage(context, error.toString(),
                                    isError: true);
                              }
                            }
                          },
                          icon: const Icon(Icons.delete_outline_rounded,
                              color: _red),
                        ),
                      ])),
            )),
      ]),
    );
  }
}

class UsersPage extends StatefulWidget {
  const UsersPage({required this.controller, super.key});
  final FriendsPayController controller;
  @override
  State<UsersPage> createState() => _UsersPageState();
}

class _UsersPageState extends State<UsersPage> {
  final _search = TextEditingController();
  Future<List<Map<String, dynamic>>>? _users;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _users = widget.controller.searchUsers('');
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _searchUsers(String query) =>
      setState(() => _users = widget.controller.searchUsers(query));

  Future<void> _add(Map<String, dynamic> user) async {
    setState(() => _busy = true);
    try {
      await widget.controller
          .addRegisteredFriend((user['username'] ?? '').toString());
      await widget.controller.refresh();
      if (mounted) {
        showMessage(context, '${_friendName(user)} added to your friends.');
      }
    } catch (error) {
      if (mounted) showMessage(context, error.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) =>
      ListView(padding: const EdgeInsets.all(16), children: [
        const Text(
            'Find registered FriendsPay accounts and connect them to your list.',
            style: TextStyle(color: _muted)),
        const SizedBox(height: 14),
        TextField(
            controller: _search,
            onChanged: _searchUsers,
            decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search by name or username')),
        const SizedBox(height: 14),
        if (_busy) const LinearProgressIndicator(),
        FutureBuilder<List<Map<String, dynamic>>>(
          future: _users,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Padding(
                  padding: EdgeInsets.all(28),
                  child: Center(child: CircularProgressIndicator()));
            }
            if (snapshot.hasError) {
              return _EmptyCard(
                  icon: Icons.cloud_off_rounded,
                  title: 'Could not load users',
                  message: snapshot.error.toString());
            }
            final rows = snapshot.data ?? [];
            if (rows.isEmpty) {
              return const _EmptyCard(
                  icon: Icons.person_search_rounded,
                  title: 'No users found',
                  message: 'Try another name or username.');
            }
            return Column(
                children: rows.map((user) {
              final linked = widget.controller.friends.any((friend) =>
                  friend['registeredUserId']?.toString() ==
                  user['id']?.toString());
              return Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    leading: _Avatar(name: _friendName(user)),
                    title: Text(_friendName(user),
                        style: const TextStyle(fontWeight: FontWeight.w800)),
                    subtitle: Text('@${user['username'] ?? ''}'),
                    trailing: linked
                        ? const Icon(Icons.check_circle, color: _green)
                        : IconButton(
                            onPressed: _busy ? null : () => _add(user),
                            icon: const Icon(Icons.person_add_alt_1_rounded,
                                color: _purple)),
                  ));
            }).toList());
          },
        ),
      ]);
}

class RegisterUserPage extends StatefulWidget {
  const RegisterUserPage({required this.controller, super.key});
  final FriendsPayController controller;
  @override
  State<RegisterUserPage> createState() => _RegisterUserPageState();
}

class _RegisterUserPageState extends State<RegisterUserPage> {
  final _form = GlobalKey<FormState>();
  final _username = TextEditingController();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _createdUsername;
  String? _createdPassword;
  String? _error;
  @override
  void dispose() {
    _username.dispose();
    _name.dispose();
    _phone.dispose();
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
      _createdUsername = null;
      _createdPassword = null;
    });
    try {
      final response = await widget.controller.registerUser(
        username: _username.text,
        password: _password.text,
        displayName: _name.text,
        phone: _phone.text,
      );
      if (mounted) {
        setState(() {
          _createdUsername = response['credentials']?['username']?.toString() ??
              response['user']?['username']?.toString() ??
              _username.text.trim();
          _createdPassword = response['credentials']?['password']?.toString();
        });
      }
      _form.currentState!.reset();
      _username.clear();
      _name.clear();
      _phone.clear();
      _password.clear();
      _confirm.clear();
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) =>
      ListView(padding: const EdgeInsets.all(16), children: [
        const Text(
            'Create login details for a new FriendsPay user. They will be asked to change the temporary password on first sign-in.',
            style: TextStyle(color: _muted)),
        const SizedBox(height: 16),
        Card(
            child: Padding(
                padding: const EdgeInsets.all(18),
                child: Form(
                    key: _form,
                    child: Column(children: [
                      TextFormField(
                          controller: _username,
                          decoration:
                              const InputDecoration(labelText: 'Username *'),
                          validator: (v) => v == null || v.trim().length < 3
                              ? 'Use at least 3 characters'
                              : null),
                      const SizedBox(height: 12),
                      TextFormField(
                          controller: _password,
                          obscureText: true,
                          decoration: const InputDecoration(
                              labelText: 'Temporary password *'),
                          validator: (v) => v == null || v.length < 4
                              ? 'Use at least 4 characters'
                              : null),
                      const SizedBox(height: 12),
                      TextFormField(
                          controller: _confirm,
                          obscureText: true,
                          decoration: const InputDecoration(
                              labelText: 'Confirm password *'),
                          validator: (v) => v != _password.text
                              ? 'Passwords do not match'
                              : null),
                      const SizedBox(height: 12),
                      TextFormField(
                          controller: _name,
                          decoration: const InputDecoration(
                              labelText: 'Display name (optional)')),
                      const SizedBox(height: 12),
                      TextFormField(
                          controller: _phone,
                          keyboardType: TextInputType.phone,
                          decoration: const InputDecoration(
                              labelText: 'Mobile number (optional)')),
                      if (_error != null)
                        Padding(
                            padding: const EdgeInsets.only(top: 12),
                            child: Text(_error!,
                                style: const TextStyle(color: _red))),
                      if (_createdUsername != null)
                        Padding(
                            padding: const EdgeInsets.only(top: 12),
                            child: Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                    color: const Color(0xFFE7F8F1),
                                    borderRadius: BorderRadius.circular(12)),
                                child: Text(
                                    'Account created. Username: @$_createdUsername${_createdPassword == null ? '' : '\nTemporary password: $_createdPassword'}\nGive these details to the new user.',
                                    style: const TextStyle(
                                        color: Color(0xFF087D58),
                                        fontWeight: FontWeight.w700)))),
                      const SizedBox(height: 16),
                      SizedBox(
                          width: double.infinity,
                          child: FilledButton.icon(
                              onPressed: _busy ? null : _create,
                              icon: const Icon(Icons.person_add_alt_1_rounded),
                              label: Text(
                                  _busy ? 'Creating…' : 'Create account'))),
                    ])))),
      ]);
}

class AccountPage extends StatefulWidget {
  const AccountPage({required this.controller, super.key});
  final FriendsPayController controller;
  @override
  State<AccountPage> createState() => _AccountPageState();
}

class _AccountPageState extends State<AccountPage> {
  final _form = GlobalKey<FormState>();
  late final _displayName = TextEditingController(
      text: widget.controller.user?['displayName']?.toString() ?? '');
  late final _phone = TextEditingController(
      text: widget.controller.user?['phone']?.toString() ?? '');
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;
  @override
  void dispose() {
    _displayName.dispose();
    _phone.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.controller.updateProfile(
          displayName: _displayName.text,
          phone: _phone.text,
          password: _password.text);
      _password.clear();
      if (mounted) showMessage(context, 'Account details saved.');
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) =>
      ListView(padding: const EdgeInsets.all(16), children: [
        const Text(
            'Your username is fixed. You can update your display name, phone number, and password.',
            style: TextStyle(color: _muted)),
        const SizedBox(height: 14),
        Card(
            child: Padding(
                padding: const EdgeInsets.all(18),
                child: Form(
                    key: _form,
                    child: Column(children: [
                      TextFormField(
                          initialValue:
                              widget.controller.user?['username']?.toString() ??
                                  '',
                          readOnly: true,
                          decoration: const InputDecoration(
                              labelText: 'Username',
                              prefixIcon: Icon(Icons.alternate_email_rounded))),
                      const SizedBox(height: 12),
                      TextFormField(
                          controller: _displayName,
                          decoration:
                              const InputDecoration(labelText: 'Display name')),
                      const SizedBox(height: 12),
                      TextFormField(
                          controller: _phone,
                          keyboardType: TextInputType.phone,
                          decoration: const InputDecoration(
                              labelText: 'Mobile number')),
                      const SizedBox(height: 12),
                      TextFormField(
                          controller: _password,
                          obscureText: true,
                          decoration: const InputDecoration(
                              labelText: 'New password (optional)'),
                          validator: (v) =>
                              v != null && v.isNotEmpty && v.length < 4
                                  ? 'Use at least 4 characters'
                                  : null),
                      if (_error != null)
                        Padding(
                            padding: const EdgeInsets.only(top: 12),
                            child: Text(_error!,
                                style: const TextStyle(color: _red))),
                      const SizedBox(height: 16),
                      SizedBox(
                          width: double.infinity,
                          child: FilledButton(
                              onPressed: _busy ? null : _save,
                              child: Text(
                                  _busy ? 'Saving…' : 'Save account details'))),
                    ])))),
      ]);
}

class AddAssignmentSheet extends StatefulWidget {
  const AddAssignmentSheet({required this.controller, super.key});
  final FriendsPayController controller;
  @override
  State<AddAssignmentSheet> createState() => _AddAssignmentSheetState();
}

class _AddAssignmentSheetState extends State<AddAssignmentSheet> {
  final _amount = TextEditingController();
  final _reason = TextEditingController();
  final _picker = ImagePicker();
  final Set<String> _selected = {};
  List<XFile> _photos = [];
  bool _busy = false;

  List<Map<String, dynamic>> get _registeredFriends => widget.controller.friends
      .where(
          (friend) => (friend['registeredUserId'] ?? '').toString().isNotEmpty)
      .toList();

  @override
  void dispose() {
    _amount.dispose();
    _reason.dispose();
    super.dispose();
  }

  Future<void> _pickPhotos() async {
    final remaining = 3 - _photos.length;
    if (remaining <= 0) {
      showMessage(context, 'You can attach up to 3 proof photos.',
          isError: true);
      return;
    }
    try {
      final selected = await _picker.pickMultiImage(
          maxWidth: 1600, maxHeight: 1600, imageQuality: 78);
      if (!mounted || selected.isEmpty) return;
      setState(() => _photos = [..._photos, ...selected.take(remaining)]);
    } catch (error) {
      if (mounted) {
        showMessage(context, 'Could not open photos: $error', isError: true);
      }
    }
  }

  Future<void> _save() async {
    final amount = double.tryParse(_amount.text.trim());
    if (_selected.isEmpty) {
      showMessage(context, 'Select one or more friends.', isError: true);
      return;
    }
    if (amount == null || amount <= 0) {
      showMessage(context, 'Enter an amount greater than zero.', isError: true);
      return;
    }
    if (_reason.text.trim().isEmpty) {
      showMessage(context, 'Enter a reason for the assignment.', isError: true);
      return;
    }
    setState(() => _busy = true);
    try {
      final recipients = _registeredFriends
          .where((friend) => _selected.contains(_friendId(friend)))
          .toList();
      await widget.controller.assignMoney(
        recipients: recipients,
        amount: amount,
        reason: _reason.text,
        proofImages: await _encodePhotos(_photos),
      );
      if (mounted) {
        Navigator.pop(context);
        showMessage(context,
            'Request sent. Friends must accept it before the balance changes.');
      }
    } catch (error) {
      if (mounted) showMessage(context, error.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final friends = _registeredFriends;
    return SizedBox(
      height: MediaQuery.sizeOf(context).height * .92,
      child: Column(children: [
        Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 12, 10),
            child: Row(children: [
              const Expanded(
                  child: Text('Assign money owed',
                      style: TextStyle(
                          fontSize: 20,
                          color: _ink,
                          fontWeight: FontWeight.w900))),
              IconButton(
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close_rounded)),
            ])),
        const Divider(height: 1),
        Expanded(
            child: ListView(padding: const EdgeInsets.all(18), children: [
          const Text(
              'Choose the friends who owe you. Each selected friend gets the same amount and can accept or reject it.',
              style: TextStyle(color: _muted)),
          const SizedBox(height: 14),
          if (friends.isEmpty)
            const _EmptyCard(
                icon: Icons.people_outline,
                title: 'No registered friends yet',
                message: 'Connect a registered account from Users first.')
          else ...[
            CheckboxListTile(
              value: _selected.length == friends.length && friends.isNotEmpty,
              onChanged: (checked) => setState(() {
                if (checked == true) {
                  _selected.addAll(friends.map(_friendId));
                } else {
                  _selected.clear();
                }
              }),
              title: const Text('Select all members',
                  style: TextStyle(fontWeight: FontWeight.w700)),
              contentPadding: const EdgeInsets.symmetric(horizontal: 8),
              controlAffinity: ListTileControlAffinity.leading,
            ),
            ...friends.map((friend) => CheckboxListTile(
                  value: _selected.contains(_friendId(friend)),
                  onChanged: (checked) => setState(() {
                    if (checked == true) {
                      _selected.add(_friendId(friend));
                    } else {
                      _selected.remove(_friendId(friend));
                    }
                  }),
                  title: Text(_friendName(friend),
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('@${friend['registeredUsername'] ?? ''}',
                      style: const TextStyle(color: _muted)),
                  secondary: _Avatar(name: _friendName(friend)),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 8),
                  controlAffinity: ListTileControlAffinity.leading,
                )),
          ],
          const SizedBox(height: 12),
          TextField(
              controller: _amount,
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
              inputFormatters: [
                FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d{0,2}'))
              ],
              decoration: const InputDecoration(
                  labelText: 'Amount (LKR)', prefixText: 'LKR ')),
          const SizedBox(height: 12),
          TextField(
              controller: _reason,
              maxLines: 2,
              maxLength: 180,
              decoration: const InputDecoration(
                  labelText: 'Reason / for what?',
                  hintText: 'e.g. Lunch I paid for')),
          const SizedBox(height: 4),
          _PhotoPicker(
              photos: _photos,
              onPick: _pickPhotos,
              onRemove: (photo) => setState(() => _photos.remove(photo))),
        ])),
        SafeArea(
            top: false,
            child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
                child: SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                        onPressed: _busy || friends.isEmpty ? null : _save,
                        icon: _busy
                            ? const SizedBox.square(
                                dimension: 18,
                                child: CircularProgressIndicator(
                                    strokeWidth: 2, color: Colors.white))
                            : const Icon(Icons.send_rounded),
                        label:
                            Text(_busy ? 'Sending…' : 'Send for approval'))))),
      ]),
    );
  }
}

Future<void> showSettlementSheet(BuildContext context,
        FriendsPayController controller, Map<String, dynamic> friend) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => SettlementSheet(controller: controller, friend: friend),
    );

class SettlementSheet extends StatefulWidget {
  const SettlementSheet(
      {required this.controller, required this.friend, super.key});
  final FriendsPayController controller;
  final Map<String, dynamic> friend;
  @override
  State<SettlementSheet> createState() => _SettlementSheetState();
}

class _SettlementSheetState extends State<SettlementSheet> {
  final _amount = TextEditingController();
  final _picker = ImagePicker();
  final _methods = const ['Cash', 'Bank transfer', 'Digital wallet', 'Other'];
  String _method = 'Cash';
  bool _full = true;
  bool _busy = false;
  List<XFile> _photos = [];

  double get _balance =>
      widget.controller.balanceFor(_friendId(widget.friend)).abs();
  bool get _friendOwes =>
      widget.controller.balanceFor(_friendId(widget.friend)) > 0;

  @override
  void initState() {
    super.initState();
    _amount.text = _balance.toStringAsFixed(2);
  }

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  Future<void> _pickPhotos() async {
    final remaining = 3 - _photos.length;
    if (remaining <= 0) {
      showMessage(context, 'You can attach up to 3 proof photos.',
          isError: true);
      return;
    }
    try {
      final selected = await _picker.pickMultiImage(
          maxWidth: 1600, maxHeight: 1600, imageQuality: 78);
      if (mounted && selected.isNotEmpty) {
        setState(() => _photos = [..._photos, ...selected.take(remaining)]);
      }
    } catch (error) {
      if (mounted) {
        showMessage(context, 'Could not open photos: $error', isError: true);
      }
    }
  }

  Future<void> _submit() async {
    final amount = double.tryParse(_amount.text.trim());
    if (amount == null || amount <= 0 || amount > _balance + 0.01) {
      showMessage(context, 'Enter an amount up to LKR ${_money(_balance)}.',
          isError: true);
      return;
    }
    setState(() => _busy = true);
    try {
      await widget.controller.requestSettlement(
        friend: widget.friend,
        amount: amount,
        method: _method,
        proofImages: await _encodePhotos(_photos),
      );
      if (mounted) {
        Navigator.pop(context);
        showMessage(context,
            'Settlement request sent. The other user must accept it before the balance changes.');
      }
    } catch (error) {
      if (mounted) showMessage(context, error.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => SizedBox(
        height: MediaQuery.sizeOf(context).height * .86,
        child: Column(children: [
          Padding(
              padding: const EdgeInsets.fromLTRB(20, 14, 12, 10),
              child: Row(children: [
                const Expanded(
                    child: Text('Settle up',
                        style: TextStyle(
                            fontSize: 20,
                            color: _ink,
                            fontWeight: FontWeight.w900))),
                IconButton(
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.close_rounded)),
              ])),
          const Divider(height: 1),
          Expanded(
              child: ListView(padding: const EdgeInsets.all(18), children: [
            Card(
                color: const Color(0xFFEDEBFF),
                child: Padding(
                    padding: const EdgeInsets.all(15),
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                              _friendOwes
                                  ? '${_friendName(widget.friend)} owes you'
                                  : 'You owe ${_friendName(widget.friend)}',
                              style: const TextStyle(
                                  color: _ink, fontWeight: FontWeight.w700)),
                          Text('LKR ${_money(_balance)}',
                              style: const TextStyle(
                                  color: _purple,
                                  fontSize: 23,
                                  fontWeight: FontWeight.w900)),
                          const Text(
                              'Balance updates only after the other user accepts.',
                              style: TextStyle(color: _muted, fontSize: 12)),
                        ]))),
            const SizedBox(height: 14),
            SegmentedButton<bool>(
              segments: const [
                ButtonSegment(value: true, label: Text('Full settlement')),
                ButtonSegment(value: false, label: Text('Partial')),
              ],
              selected: {_full},
              onSelectionChanged: (value) => setState(() {
                _full = value.first;
                _amount.text = _full ? _balance.toStringAsFixed(2) : '';
              }),
            ),
            const SizedBox(height: 14),
            TextField(
                controller: _amount,
                readOnly: _full,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                inputFormatters: [
                  FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d{0,2}'))
                ],
                decoration: const InputDecoration(
                    labelText: 'Amount (LKR)', prefixText: 'LKR ')),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
                initialValue: _method,
                decoration: const InputDecoration(labelText: 'Payment method'),
                items: _methods
                    .map((method) =>
                        DropdownMenuItem(value: method, child: Text(method)))
                    .toList(),
                onChanged: (value) =>
                    setState(() => _method = value ?? 'Cash')),
            const SizedBox(height: 14),
            _PhotoPicker(
                photos: _photos,
                onPick: _pickPhotos,
                onRemove: (photo) => setState(() => _photos.remove(photo))),
            const SizedBox(height: 4),
            const Text(
                'Proof photos are optional. The other user can review them before accepting.',
                style: TextStyle(color: _muted, fontSize: 12)),
          ])),
          SafeArea(
              top: false,
              child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
                  child: SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                          onPressed: _busy ? null : _submit,
                          icon: _busy
                              ? const SizedBox.square(
                                  dimension: 18,
                                  child: CircularProgressIndicator(
                                      strokeWidth: 2, color: Colors.white))
                              : const Icon(Icons.send_rounded),
                          label: Text(
                              _busy ? 'Sending…' : 'Send for acceptance'))))),
        ]),
      );
}

Future<List<String>> _encodePhotos(List<XFile> photos) async {
  final values = <String>[];
  for (final photo in photos.take(3)) {
    final bytes = await photo.readAsBytes();
    final lower = photo.name.toLowerCase();
    final mime = lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';
    values.add('data:$mime;base64,${base64Encode(bytes)}');
  }
  return values;
}

class _PhotoPicker extends StatelessWidget {
  const _PhotoPicker(
      {required this.photos, required this.onPick, required this.onRemove});
  final List<XFile> photos;
  final VoidCallback onPick;
  final ValueChanged<XFile> onRemove;
  @override
  Widget build(BuildContext context) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Expanded(
              child: Text('Proof photos (optional, up to 3)',
                  style: TextStyle(color: _ink, fontWeight: FontWeight.w700))),
          OutlinedButton.icon(
              onPressed: photos.length >= 3 ? null : onPick,
              icon: const Icon(Icons.add_photo_alternate_outlined),
              label: Text('${photos.length}/3')),
        ]),
        if (photos.isNotEmpty)
          SizedBox(
              height: 88,
              child: ListView(
                  scrollDirection: Axis.horizontal,
                  children: photos
                      .map((photo) => Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: Stack(children: [
                              ClipRRect(
                                  borderRadius: BorderRadius.circular(12),
                                  child: Image.file(File(photo.path),
                                      width: 88,
                                      height: 88,
                                      fit: BoxFit.cover)),
                              Positioned(
                                  right: 2,
                                  top: 2,
                                  child: GestureDetector(
                                      onTap: () => onRemove(photo),
                                      child: const CircleAvatar(
                                          radius: 12,
                                          backgroundColor: Colors.black54,
                                          child: Icon(Icons.close,
                                              size: 14, color: Colors.white)))),
                            ]),
                          ))
                      .toList())),
      ]);
}

class _ProofGallery extends StatelessWidget {
  const _ProofGallery({required this.images});
  final List<dynamic> images;
  @override
  Widget build(BuildContext context) {
    final valid = images
        .whereType<String>()
        .where((image) => image.startsWith('data:image/'))
        .take(3)
        .toList();
    if (valid.isEmpty) return const SizedBox.shrink();
    return Wrap(spacing: 8, runSpacing: 8, children: [
      for (var i = 0; i < valid.length; i++)
        GestureDetector(
          onTap: () => showDialog<void>(
              context: context,
              builder: (_) => Dialog(
                  child: InteractiveViewer(
                      child: _dataImage(valid[i], fit: BoxFit.contain)))),
          child: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: SizedBox(
                  width: 76,
                  height: 76,
                  child: _dataImage(valid[i], fit: BoxFit.cover))),
        ),
    ]);
  }
}

Widget _dataImage(String data, {required BoxFit fit}) {
  final comma = data.indexOf(',');
  if (comma < 0) return const ColoredBox(color: Color(0xFFE9EDF4));
  try {
    return Image.memory(base64Decode(data.substring(comma + 1)), fit: fit);
  } catch (_) {
    return const ColoredBox(color: Color(0xFFE9EDF4));
  }
}

class _TransactionTile extends StatelessWidget {
  const _TransactionTile(
      {required this.transaction, required this.friend, required this.onTap});
  final Map<String, dynamic> transaction;
  final Map<String, dynamic>? friend;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final status = (transaction['approvalStatus'] ?? 'accepted').toString();
    final pending = status == 'pending';
    final rejected = status == 'rejected';
    final amount = transaction['amount'] is num
        ? (transaction['amount'] as num).toDouble()
        : double.tryParse('${transaction['amount']}') ?? 0;
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        onTap: onTap,
        leading: _Avatar(name: _friendName(friend ?? {'name': 'Friend'})),
        title: Text((transaction['desc'] ?? 'Money transaction').toString(),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(color: _ink, fontWeight: FontWeight.w700)),
        subtitle: Text(
            '${_friendName(friend ?? {
                  'name': 'Friend'
                })} · ${_dateText(transaction['date'])} · ${status[0].toUpperCase()}${status.substring(1)}',
            style: const TextStyle(color: _muted, fontSize: 12)),
        trailing: Text('LKR ${_money(amount)}',
            style: TextStyle(
                color: rejected
                    ? _red
                    : pending
                        ? const Color(0xFFDA9822)
                        : _ink,
                fontWeight: FontWeight.w900)),
      ),
    );
  }
}

void showTransactionDetails(BuildContext context, Map<String, dynamic> tx,
    {Map<String, dynamic>? friend}) {
  final amount = tx['amount'] is num
      ? (tx['amount'] as num).toDouble()
      : double.tryParse('${tx['amount']}') ?? 0;
  showModalBottomSheet<void>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (context) => Padding(
            padding: const EdgeInsets.all(20),
            child: SingleChildScrollView(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                  Text(_friendName(friend ?? {'name': 'Friend'}),
                      style: const TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.w900,
                          color: _ink)),
                  const SizedBox(height: 8),
                  Text('LKR ${_money(amount)}',
                      style: const TextStyle(
                          fontSize: 25,
                          fontWeight: FontWeight.w900,
                          color: _purple)),
                  const SizedBox(height: 8),
                  Text((tx['desc'] ?? 'Transaction').toString(),
                      style: const TextStyle(color: _muted)),
                  const SizedBox(height: 8),
                  Text(
                      'Status: ${(tx['approvalStatus'] ?? 'accepted').toString()}',
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  if ((tx['date'] ?? '').toString().isNotEmpty)
                    Padding(
                        padding: const EdgeInsets.only(top: 5),
                        child: Text('Date: ${_dateText(tx['date'])}')),
                  if ((tx['paymentMethod'] ?? '').toString().isNotEmpty)
                    Padding(
                        padding: const EdgeInsets.only(top: 5),
                        child: Text('Method: ${tx['paymentMethod']}')),
                  if ((tx['rejectionReason'] ?? '').toString().isNotEmpty)
                    Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(
                            'Rejection reason: ${tx['rejectionReason']}',
                            style: const TextStyle(color: _red))),
                  if (tx['proofImages'] is List &&
                      (tx['proofImages'] as List).isNotEmpty) ...[
                    const SizedBox(height: 16),
                    const Text('Proof photos',
                        style: TextStyle(fontWeight: FontWeight.w800)),
                    const SizedBox(height: 8),
                    _ProofGallery(
                        images: List<dynamic>.from(tx['proofImages'] as List)),
                  ],
                  const SizedBox(height: 12),
                ])),
          ));
}

class _ReasonDialog extends StatefulWidget {
  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
  final _reason = TextEditingController();
  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Reject transaction'),
        content: TextField(
            controller: _reason,
            autofocus: true,
            maxLength: 300,
            maxLines: 3,
            decoration: const InputDecoration(
                labelText: 'Reason (required)',
                hintText: 'Explain why you are rejecting it')),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () {
                if (_reason.text.trim().isEmpty) {
                  showMessage(context, 'Enter a reason to reject.',
                      isError: true);
                  return;
                }
                Navigator.pop(context, _reason.text.trim());
              },
              child: const Text('Reject')),
        ],
      );
}

class _Avatar extends StatelessWidget {
  const _Avatar({required this.name});
  final String name;
  @override
  Widget build(BuildContext context) {
    final initial =
        name.trim().isEmpty ? '?' : name.trim().characters.first.toUpperCase();
    return CircleAvatar(
        backgroundColor: const Color(0xFFEDEBFF),
        child: Text(initial,
            style:
                const TextStyle(color: _purple, fontWeight: FontWeight.w900)));
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.label, required this.color});
  final String label;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
            color: color.withValues(alpha: .10),
            borderRadius: BorderRadius.circular(99)),
        child: Text(label,
            style: TextStyle(
                color: color, fontSize: 11, fontWeight: FontWeight.w800)),
      );
}

class _EmptyCard extends StatelessWidget {
  const _EmptyCard(
      {required this.icon, required this.title, required this.message});
  final IconData icon;
  final String title;
  final String message;
  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(children: [
              Icon(icon, size: 34, color: _purple),
              const SizedBox(height: 10),
              Text(title,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                      color: _ink, fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              Text(message,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: _muted)),
            ])),
      );
}
