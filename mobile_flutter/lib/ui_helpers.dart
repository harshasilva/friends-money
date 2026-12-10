import 'package:material_ui/material_ui.dart';

void showMessage(BuildContext context, String message, {bool isError = false}) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(
      content: Text(message),
      backgroundColor:
          isError ? const Color(0xFFDE3D44) : const Color(0xFF25334A),
      behavior: SnackBarBehavior.floating,
    ));
}
