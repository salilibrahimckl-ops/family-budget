import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../categories.dart';
import '../repo.dart';
import 'common.dart';

bool _auto(Txn t) => t.source == 'sms' || t.source == 'iphone';

/// Pairs that look like the same payment recorded twice: (keep, duplicate).
List<(Txn, Txn)> findDuplicates(List<Txn> txns) {
  final list = txns
      .where((t) => t.amount > 0 && t.category != kIgnored && t.source != 'adjust' && t.source != 'refund')
      .toList()
    ..sort((a, b) => a.date.compareTo(b.date));
  final used = <String>{};
  final out = <(Txn, Txn)>[];
  for (var i = 0; i < list.length; i++) {
    final a = list[i];
    if (used.contains(a.id)) continue;
    for (var j = i + 1; j < list.length; j++) {
      final b = list[j];
      if (used.contains(b.id) || a.member != b.member || (a.amount - b.amount).abs() > 0.009) continue;
      final gap = b.date.difference(a.date).abs();
      bool dup;
      if (_auto(a) && _auto(b)) {
        // Two bank SMS: same payee within 15 minutes (different refs would be
        // two real payments, e.g. two ₹85 train tickets).
        final refA = a.id.startsWith('ref_'), refB = b.id.startsWith('ref_');
        dup = !(refA && refB) && a.payeeKey == b.payeeKey && gap.inMinutes <= 15;
      } else if (_auto(a) || _auto(b)) {
        // Added by hand / GPay entry and also by the bank SMS (cash can't be in an SMS).
        final hand = _auto(a) ? b : a;
        dup = gap.inHours <= 36 && hand.paidFrom != 'cash';
      } else {
        // Twice by hand: only if entered within minutes (a daily ₹50 auto fare is real).
        dup = gap.inMinutes <= 10 && a.payeeKey == b.payeeKey;
      }
      if (!dup) continue;
      // Keep the bank SMS copy; otherwise the earlier one.
      final keep = _auto(b) && !_auto(a) ? b : a;
      final drop = identical(keep, a) ? b : a;
      out.add((keep, drop));
      used..add(a.id)..add(b.id);
      break;
    }
  }
  return out;
}

/// Overview: "N payments may be counted twice".
class DuplicatesCard extends StatelessWidget {
  const DuplicatesCard({super.key, required this.repo, required this.txns});
  final Repo repo;
  final List<Txn> txns;

  @override
  Widget build(BuildContext context) {
    final pairs = findDuplicates(txns);
    if (pairs.isEmpty) return const SizedBox.shrink();
    final cs = Theme.of(context).colorScheme;
    final total = pairs.fold<double>(0, (s, p) => s + p.$2.amount);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Card(
        color: cs.tertiaryContainer,
        child: ListTile(
          leading: const Icon(Icons.copy_all_outlined),
          title: Text('${pairs.length} payment${pairs.length == 1 ? '' : 's'} may be counted twice'),
          subtitle: Text('${money(total)} extra. Tap to review.'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _review(context, pairs),
        ),
      ),
    );
  }

  String _src(Txn t) => switch (t.source) {
        'sms' => 'bank SMS',
        'iphone' => 'bank SMS (iPhone)',
        'manual' => 'added by hand',
        'quick' => 'GPay entry',
        'card' => 'card OTP',
        _ => t.source,
      };

  Future<void> _review(BuildContext context, List<(Txn, Txn)> pairs) async {
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) {
        final tt = Theme.of(ctx).textTheme;
        final f = DateFormat('d MMM, h:mm a');
        return DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.7,
          builder: (ctx, sc) => ListView(controller: sc, padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
            Row(children: [
              Expanded(child: Text('Counted twice?', style: tt.titleLarge)),
              FilledButton(
                onPressed: () async {
                  for (final p in pairs) {
                    await repo.removeDuplicate(p.$2, p.$1);
                  }
                  if (ctx.mounted) Navigator.pop(ctx);
                },
                child: const Text('Remove all copies'),
              ),
            ]),
            const SizedBox(height: 4),
            Text('Each pair has the same person and amount. The bank SMS copy is kept.', style: tt.bodySmall),
            for (final p in pairs)
              Card(
                margin: const EdgeInsets.only(top: 10),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(14, 10, 6, 6),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${money(p.$1.amount)} · ${p.$1.member}', style: tt.titleSmall),
                    Text('Keep: ${p.$1.payee} · ${_src(p.$1)} · ${f.format(p.$1.date)}', style: tt.bodySmall),
                    Text('Copy: ${p.$2.payee} · ${_src(p.$2)} · ${f.format(p.$2.date)}', style: tt.bodySmall),
                    Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                      TextButton(
                        onPressed: () async {
                          await repo.removeDuplicate(p.$2, p.$1);
                          if (ctx.mounted) Navigator.pop(ctx);
                        },
                        child: const Text('Remove copy'),
                      ),
                    ]),
                  ]),
                ),
              ),
            const SizedBox(height: 8),
            Text('Two real payments of the same amount? Leave them; this list only suggests.', style: tt.bodySmall),
          ]),
        );
      },
    );
  }
}
