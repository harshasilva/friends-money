import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'friends_pay_api.dart';

class FriendsPayController extends ChangeNotifier {
  FriendsPayController({FriendsPayApi? api}) : api = api ?? FriendsPayApi();

  final FriendsPayApi api;
  final SharedPreferencesAsync _preferences = SharedPreferencesAsync();

  Map<String, dynamic>? user;
  List<Map<String, dynamic>> friends = [];
  List<Map<String, dynamic>> transactions = [];
  List<Map<String, dynamic>> notifications = [];
  bool loading = true;
  bool saving = false;
  String? error;

  String get userId => (user?['id'] ?? '').toString();
  bool get signedIn => user != null;
  bool get mustChangeCredentials => user?['mustChangeCredentials'] == true;

  Future<void> restoreSession() async {
    loading = true;
    notifyListeners();
    final savedToken = await _preferences.getString('friendspay_token');
    if (savedToken == null || savedToken.isEmpty) {
      loading = false;
      notifyListeners();
      return;
    }
    api.token = savedToken;
    try {
      final me = await api.get('/api/auth/me');
      if (me['authenticated'] == true && me['user'] is Map) {
        user = _map(me['user']);
        await refresh();
      } else {
        await _clearSession();
      }
    } on ApiException {
      await _clearSession();
      error = 'Could not restore your session. Please sign in again.';
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<void> login(String username, String password) async {
    saving = true;
    error = null;
    notifyListeners();
    try {
      final response = await api.post('/api/auth/login',
          authenticated: false,
          body: {'username': username.trim(), 'password': password});
      api.token = response['token']?.toString();
      if (api.token == null || response['user'] is! Map) {
        throw const ApiException('Sign-in response was incomplete.');
      }
      await _preferences.setString('friendspay_token', api.token!);
      user = _map(response['user']);
      await refresh();
    } finally {
      saving = false;
      notifyListeners();
    }
  }

  Future<void> changeFirstLoginCredentials(
      String username, String password) async {
    final response = await api.post('/api/auth/change-credentials', body: {
      'username': username.trim(),
      'password': password,
    });
    if (response['user'] is Map) user = _map(response['user']);
    notifyListeners();
    await refresh();
  }

  Future<void> logout() async {
    try {
      await api.post('/api/auth/logout');
    } catch (_) {
      // The local session is still cleared if the server cannot be reached.
    }
    await _clearSession();
  }

  Future<void> _clearSession() async {
    await _preferences.remove('friendspay_token');
    api.token = null;
    user = null;
    friends = [];
    transactions = [];
    notifications = [];
    notifyListeners();
  }

  Future<void> refresh() async {
    final response = await api.get('/api/data');
    friends = _maps(response['friends']);
    transactions = _maps(response['transactions']);
    notifications = _maps(response['notifications']);
    notifyListeners();
  }

  double balanceFor(String friendId) {
    var balance = 0.0;
    for (final tx in transactions) {
      if (tx['friendId']?.toString() != friendId) continue;
      if (tx['approvalStatus'] == 'pending' ||
          tx['approvalStatus'] == 'rejected') {
        continue;
      }
      final amount = _number(tx['amount']);
      switch (tx['type']) {
        case 'friend_owes_me':
        case 'owe':
        case 'i_gave_friend':
          balance += amount;
        case 'i_owe_friend':
        case 'friend_gave_me':
          balance -= amount;
        case 'payment':
        case 'settle':
          if (tx['settleDirection'] == 'friend_paid') {
            balance -= amount;
          } else if (tx['settleDirection'] == 'i_paid') {
            balance += amount;
          } else if (balance > 0) {
            balance -= amount;
          } else {
            balance += amount;
          }
        case 'adjustment':
          balance += _number(tx['delta']);
      }
    }
    return balance;
  }

  double get totalOwedToMe => friends.fold<double>(
      0, (sum, friend) => sum + max(0.0, balanceFor(_id(friend))).toDouble());

  double get totalIOwe => friends.fold<double>(
      0, (sum, friend) => sum + max(0.0, -balanceFor(_id(friend))).toDouble());

  int get pendingReviewCount => transactions
      .where((tx) =>
          tx['approvalStatus'] == 'pending' && tx['approvalUserId'] == userId)
      .length;

  int get rejectedMessageCount => transactions
      .where((tx) =>
          tx['approvalStatus'] == 'rejected' &&
          tx['creatorUserId'] == userId &&
          tx['rejectionCleared'] != true &&
          tx['rejectionCleared'] != 1)
      .length;

  List<Map<String, dynamic>> get pendingItems => transactions
      .where((tx) =>
          tx['approvalStatus'] == 'pending' &&
              (tx['approvalUserId'] == userId ||
                  tx['creatorUserId'] == userId) ||
          tx['approvalStatus'] == 'rejected' &&
              tx['creatorUserId'] == userId &&
              tx['rejectionCleared'] != true &&
              tx['rejectionCleared'] != 1)
      .toList()
      .reversed
      .toList();

  List<Map<String, dynamic>> get activeFriends =>
      friends.where((friend) => balanceFor(_id(friend)).abs() >= 0.01).toList();

  bool hasPendingSettlement(String friendId) => transactions.any((tx) =>
      (tx['type'] == 'payment' || tx['type'] == 'settle') &&
      tx['approvalStatus'] == 'pending' &&
      tx['friendId']?.toString() == friendId &&
      (tx['creatorUserId'] == userId || tx['approvalUserId'] == userId));

  Future<Map<String, dynamic>> addRegisteredFriend(String username) async {
    final response = await api.post('/api/friends/add-registered', body: {
      'username': username.trim().replaceFirst(RegExp(r'^@'), ''),
      'color': '#635BFF',
    });
    final friend = _map(response['friend']);
    if (!friends.any((existing) => _id(existing) == _id(friend))) {
      friends = [...friends, friend];
      notifyListeners();
    }
    return friend;
  }

  Future<void> assignMoney({
    required List<Map<String, dynamic>> recipients,
    required double amount,
    required String reason,
    required List<String> proofImages,
  }) async {
    if (recipients.isEmpty) {
      throw const ApiException('Select at least one friend.');
    }
    final now = DateTime.now();
    final today = now.toIso8601String().substring(0, 10);
    final newTransactions = <Map<String, dynamic>>[];
    final newNotifications = <Map<String, dynamic>>[];
    for (final friend in recipients) {
      final friendId = _id(friend);
      final friendUserId = friend['registeredUserId']?.toString();
      if (friendUserId == null || friendUserId.isEmpty) {
        throw const ApiException(
            'This friend is not linked to a registered account.');
      }
      newTransactions.add({
        'id': _uid(),
        'creatorUserId': userId,
        'approvalUserId': friendUserId,
        'type': 'friend_owes_me',
        'desc': reason.trim(),
        'amount': amount,
        'friendId': friendId,
        'date': today,
        'category': 'general',
        'paymentMethod': '',
        'approvalStatus': 'pending',
        'proofImages': proofImages,
        'createdAt': now.millisecondsSinceEpoch,
      });
      newNotifications.add(_notification(friend, 'friend_owes_me', amount,
          reason.trim(), balanceFor(friendId) + amount));
    }
    transactions = [...transactions, ...newTransactions];
    notifications = [...notifications, ...newNotifications];
    await _saveSnapshot();
    await refresh();
  }

  Future<void> requestSettlement({
    required Map<String, dynamic> friend,
    required double amount,
    required String method,
    required List<String> proofImages,
  }) async {
    final friendId = _id(friend);
    final balance = balanceFor(friendId);
    if (balance.abs() < 0.01) {
      throw const ApiException('This balance is already settled.');
    }
    if (hasPendingSettlement(friendId)) {
      throw const ApiException(
          'A settlement request is already waiting for review.');
    }
    if (amount <= 0 || amount > balance.abs() + 0.01) {
      throw const ApiException('Enter an amount within the current balance.');
    }
    final friendUserId = friend['registeredUserId']?.toString();
    if (friendUserId == null || friendUserId.isEmpty) {
      throw const ApiException('Settlement needs a registered friend account.');
    }
    final direction = balance > 0 ? 'friend_paid' : 'i_paid';
    final now = DateTime.now();
    final tx = <String, dynamic>{
      'id': _uid(),
      'creatorUserId': userId,
      'approvalUserId': friendUserId,
      'type': 'payment',
      'desc': 'Settlement request via $method',
      'amount': amount,
      'friendId': friendId,
      'settleDirection': direction,
      'paymentMethod': method,
      'date': now.toIso8601String().substring(0, 10),
      'category': 'general',
      'approvalStatus': 'pending',
      'proofImages': proofImages,
      'createdAt': now.millisecondsSinceEpoch,
    };
    transactions = [...transactions, tx];
    notifications = [
      ...notifications,
      _notification(
        friend,
        'payment',
        amount,
        'Settlement request: LKR ${amount.toStringAsFixed(2)} via $method. Please review it in Pending.',
        balance,
      )
    ];
    await _saveSnapshot();
    await refresh();
  }

  Future<void> respondToPending(String transactionId, String decision,
      {String reason = ''}) async {
    await api.post('/api/transactions/respond', body: {
      'transactionId': transactionId,
      'decision': decision,
      if (decision == 'rejected') 'reason': reason.trim(),
    });
    await refresh();
  }

  Future<void> clearRejection(String transactionId) async {
    await api.post('/api/transactions/clear-rejection', body: {
      'transactionId': transactionId,
    });
    await refresh();
  }

  Future<Map<String, dynamic>> registerUser({
    required String username,
    required String password,
    String displayName = '',
    String phone = '',
  }) async {
    return api.post('/api/auth/register-user', body: {
      'username': username.trim(),
      'password': password,
      'displayName': displayName.trim(),
      'phone': phone.trim(),
    });
  }

  Future<void> updateProfile({
    required String displayName,
    required String phone,
    String password = '',
  }) async {
    final response = await api.post('/api/auth/update-profile', body: {
      'displayName': displayName.trim(),
      'phone': phone.trim(),
      if (password.isNotEmpty) 'password': password,
    });
    if (response['user'] is Map) user = _map(response['user']);
    notifyListeners();
  }

  Future<List<Map<String, dynamic>>> searchUsers(String query) async {
    final response =
        await api.get('/api/users/search?q=${Uri.encodeQueryComponent(query)}');
    return _maps(response['users']);
  }

  Future<void> removeNotification(String id) async {
    notifications.removeWhere((item) => item['id']?.toString() == id);
    notifyListeners();
    await _saveSnapshot();
  }

  Future<void> _saveSnapshot() async {
    saving = true;
    notifyListeners();
    try {
      await api.post('/api/save', body: {
        'friends': friends,
        'transactions': transactions,
        'notifications': notifications,
        'theme': 'light',
      });
    } finally {
      saving = false;
      notifyListeners();
    }
  }

  Map<String, dynamic> _notification(Map<String, dynamic> friend, String type,
      double amount, String description, double balanceAfter) {
    final name = (friend['name'] ??
            friend['displayName'] ??
            friend['username'] ??
            'Friend')
        .toString();
    final balanceText = balanceAfter > 0.01
        ? 'Friend owes you LKR ${balanceAfter.toStringAsFixed(2)}'
        : balanceAfter < -0.01
            ? 'You owe friend LKR ${balanceAfter.abs().toStringAsFixed(2)}'
            : 'Balance is settled';
    final message = 'FriendsPay notification for $name\n'
        'Transaction: $type, LKR ${amount.toStringAsFixed(2)}\n'
        'For: $description\n$balanceText\n'
        'Date: ${DateTime.now().toLocal().toString().substring(0, 16)}';
    return {
      'id': _uid(),
      'friendId': _id(friend),
      'friendName': name,
      'phone': (friend['note'] ?? '').toString(),
      'type': type,
      'amount': amount,
      'desc': description,
      'balanceAfter': balanceAfter,
      'message': message,
      'date': DateTime.now().toIso8601String(),
      'read': false,
      'recipientUserId': friend['registeredUserId'],
      'senderUserId': userId,
    };
  }

  String _uid() =>
      '${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}${Random().nextInt(1 << 20).toRadixString(36)}';

  Map<String, dynamic> _map(dynamic value) =>
      value is Map ? Map<String, dynamic>.from(value) : <String, dynamic>{};

  List<Map<String, dynamic>> _maps(dynamic value) => value is List
      ? value
          .whereType<Map>()
          .map((row) => Map<String, dynamic>.from(row))
          .toList()
      : <Map<String, dynamic>>[];

  String _id(Map<String, dynamic> value) => (value['id'] ?? '').toString();
  double _number(dynamic value) =>
      value is num ? value.toDouble() : double.tryParse('$value') ?? 0;
}
