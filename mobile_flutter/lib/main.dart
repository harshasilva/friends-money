import 'package:material_ui/material_ui.dart';

import 'app_pages.dart';
import 'friends_pay_controller.dart';
import 'ui_helpers.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const FriendsPayApp());
}

class FriendsPayApp extends StatefulWidget {
  const FriendsPayApp({super.key});

  @override
  State<FriendsPayApp> createState() => _FriendsPayAppState();
}

class _FriendsPayAppState extends State<FriendsPayApp> {
  late final FriendsPayController controller = FriendsPayController();

  @override
  void initState() {
    super.initState();
    controller.restoreSession();
  }

  @override
  void dispose() {
    controller.api.close();
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    const primary = Color(0xFF6558F5);
    return AnimatedBuilder(
      animation: controller,
      builder: (context, _) => MaterialApp(
        title: 'FriendsPay',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          useMaterial3: true,
          colorScheme: ColorScheme.fromSeed(seedColor: primary),
          scaffoldBackgroundColor: const Color(0xFFF3F5FA),
          appBarTheme: const AppBarTheme(
            backgroundColor: Color(0xFFF3F5FA),
            foregroundColor: Color(0xFF152238),
            elevation: 0,
            centerTitle: false,
          ),
          cardTheme: CardThemeData(
            color: Colors.white,
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(20),
              side: const BorderSide(color: Color(0xFFE2E8F0)),
            ),
          ),
          inputDecorationTheme: InputDecorationTheme(
            filled: true,
            fillColor: const Color(0xFFF7F9FC),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: Color(0xFFDCE3EE)),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: Color(0xFFDCE3EE)),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: primary, width: 1.5),
            ),
            contentPadding:
                const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
          ),
          filledButtonTheme: FilledButtonThemeData(
            style: FilledButton.styleFrom(
              backgroundColor: primary,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14)),
              textStyle: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ),
        home: _homeForState(),
      ),
    );
  }

  Widget _homeForState() {
    if (controller.loading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (!controller.signedIn) return LoginPage(controller: controller);
    if (controller.mustChangeCredentials) {
      return FirstLoginPage(controller: controller);
    }
    return FriendsPayShell(controller: controller);
  }
}

class FriendsPayShell extends StatefulWidget {
  const FriendsPayShell({required this.controller, super.key});
  final FriendsPayController controller;

  @override
  State<FriendsPayShell> createState() => _FriendsPayShellState();
}

class _FriendsPayShellState extends State<FriendsPayShell> {
  String page = 'dashboard';
  bool refreshing = false;

  static const pageNames = <String, String>{
    'dashboard': 'Dashboard',
    'pending': 'Pending',
    'settle': 'Settle Up',
    'history': 'History',
    'users': 'Users',
    'register': 'Register New User',
    'notifications': 'Notifications',
    'account': 'Account Details',
  };

  void navigate(String target) {
    Navigator.of(context).maybePop();
    setState(() => page = target);
  }

  Future<void> refresh() async {
    if (refreshing) return;
    setState(() => refreshing = true);
    try {
      await widget.controller.refresh();
    } catch (error) {
      if (mounted) showMessage(context, error.toString(), isError: true);
    } finally {
      if (mounted) setState(() => refreshing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.controller;
    final selectedMain = switch (page) {
      'pending' => 1,
      'settle' => 2,
      'history' => 3,
      _ => 0,
    };
    return Scaffold(
      appBar: AppBar(
        title: Text(pageNames[page] ?? 'FriendsPay',
            style: const TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: refreshing ? null : refresh,
            icon: refreshing
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.refresh_rounded),
          ),
          const SizedBox(width: 4),
        ],
      ),
      drawer: _buildDrawer(controller),
      body: SafeArea(
        child: _buildPage(controller),
      ),
      floatingActionButton: page == 'dashboard'
          ? FloatingActionButton.extended(
              onPressed: () => showModalBottomSheet<void>(
                context: context,
                isScrollControlled: true,
                useSafeArea: true,
                builder: (_) => AddAssignmentSheet(controller: controller),
              ),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Assign money'),
            )
          : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: selectedMain,
        onDestinationSelected: (index) => navigate(
          const ['dashboard', 'pending', 'settle', 'history'][index],
        ),
        destinations: [
          const NavigationDestination(
              icon: Icon(Icons.dashboard_outlined),
              selectedIcon: Icon(Icons.dashboard_rounded),
              label: 'Home'),
          NavigationDestination(
            icon: Stack(clipBehavior: Clip.none, children: [
              const Icon(Icons.hourglass_bottom_rounded),
              if (controller.pendingReviewCount +
                      controller.rejectedMessageCount >
                  0)
                Positioned(
                    right: -9,
                    top: -8,
                    child: _PendingDot(
                        count: controller.pendingReviewCount +
                            controller.rejectedMessageCount)),
            ]),
            label: 'Pending',
          ),
          const NavigationDestination(
              icon: Icon(Icons.handshake_outlined),
              selectedIcon: Icon(Icons.handshake_rounded),
              label: 'Settle'),
          const NavigationDestination(
              icon: Icon(Icons.receipt_long_outlined),
              selectedIcon: Icon(Icons.receipt_long_rounded),
              label: 'History'),
        ],
      ),
    );
  }

  Widget _buildPage(FriendsPayController controller) => switch (page) {
        'dashboard' =>
          DashboardPage(controller: controller, onNavigate: navigate),
        'pending' => PendingPage(
            controller: controller,
            onFinished: () {
              if (controller.pendingReviewCount == 0) navigate('dashboard');
            }),
        'settle' => SettlePage(controller: controller),
        'history' => HistoryPage(controller: controller),
        'users' => UsersPage(controller: controller),
        'register' => RegisterUserPage(controller: controller),
        'notifications' => NotificationsPage(controller: controller),
        'account' => AccountPage(controller: controller),
        _ => DashboardPage(controller: controller, onNavigate: navigate),
      };

  Widget _buildDrawer(FriendsPayController controller) {
    final initial =
        (controller.user?['displayName'] ?? controller.user?['username'] ?? 'F')
            .toString()
            .characters
            .first
            .toUpperCase();
    return NavigationDrawer(
      selectedIndex: null,
      onDestinationSelected: (index) => navigate(
        const [
          'dashboard',
          'pending',
          'settle',
          'register',
          'users',
          'history',
          'notifications',
          'account'
        ][index],
      ),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 18, 20, 14),
          child: Row(children: [
            CircleAvatar(
                backgroundColor: const Color(0xFF6B5CF6),
                child: Text(initial,
                    style: const TextStyle(
                        color: Colors.white, fontWeight: FontWeight.bold))),
            const SizedBox(width: 12),
            Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                  Text(
                      (controller.user?['displayName'] ??
                              controller.user?['username'] ??
                              'Account')
                          .toString(),
                      style: const TextStyle(fontWeight: FontWeight.w800)),
                  Text('@${controller.user?['username'] ?? ''}',
                      style: const TextStyle(color: Color(0xFF748198))),
                ])),
          ]),
        ),
        const Divider(),
        const NavigationDrawerDestination(
            icon: Icon(Icons.dashboard_outlined), label: Text('Dashboard')),
        NavigationDrawerDestination(
          icon: Stack(clipBehavior: Clip.none, children: [
            const Icon(Icons.hourglass_bottom_rounded),
            if (controller.pendingReviewCount +
                    controller.rejectedMessageCount >
                0)
              Positioned(
                  right: -8,
                  top: -7,
                  child: _PendingDot(
                      count: controller.pendingReviewCount +
                          controller.rejectedMessageCount)),
          ]),
          label: const Text('Pending'),
        ),
        const NavigationDrawerDestination(
            icon: Icon(Icons.handshake_outlined), label: Text('Settle Up')),
        const NavigationDrawerDestination(
            icon: Icon(Icons.person_add_alt_1_outlined),
            label: Text('Register New User')),
        const NavigationDrawerDestination(
            icon: Icon(Icons.people_outline), label: Text('Users List')),
        const NavigationDrawerDestination(
            icon: Icon(Icons.receipt_long_outlined), label: Text('History')),
        const NavigationDrawerDestination(
            icon: Icon(Icons.notifications_none_rounded),
            label: Text('Notifications')),
        const NavigationDrawerDestination(
            icon: Icon(Icons.manage_accounts_outlined),
            label: Text('Account Details')),
        const Padding(
            padding: EdgeInsets.symmetric(horizontal: 20, vertical: 8),
            child: Divider()),
        ListTile(
          leading: const Icon(Icons.logout_rounded, color: Color(0xFFE5484D)),
          title: const Text('Sign out',
              style: TextStyle(
                  color: Color(0xFFE5484D), fontWeight: FontWeight.w700)),
          onTap: () async {
            Navigator.of(context).pop();
            await controller.logout();
          },
        ),
      ],
    );
  }
}

class _PendingDot extends StatelessWidget {
  const _PendingDot({required this.count});
  final int count;
  @override
  Widget build(BuildContext context) => Container(
        constraints: const BoxConstraints(minWidth: 18, minHeight: 18),
        padding: const EdgeInsets.symmetric(horizontal: 4),
        decoration: const BoxDecoration(
            color: Color(0xFFE5484D), shape: BoxShape.circle),
        alignment: Alignment.center,
        child: Text('$count',
            style: const TextStyle(
                color: Colors.white,
                fontSize: 10,
                fontWeight: FontWeight.w800)),
      );
}
