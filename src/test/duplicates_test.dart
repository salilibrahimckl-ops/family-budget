import 'package:flutter_test/flutter_test.dart';
import 'package:family_budget/repo.dart';
import 'package:family_budget/screens/duplicates.dart';

Txn t(String id, double a, String payee, String src, DateTime d, {String who = 'Hiba V A'}) =>
    Txn.of(id: id, amount: a, payee: payee, category: 'food', member: who, date: d, source: src);

void main() {
  test('hand entry + bank SMS of the same payment is a duplicate; SMS kept', () {
    final p = findDuplicates([
      t('m1', 120, 'TEA SHOP', 'manual', DateTime(2026, 12, 10, 9)),
      t('ref_1', 120, 'TEA SHOP', 'iphone', DateTime(2026, 12, 10, 18)),
    ]);
    expect(p.length, 1);
    expect(p.first.$1.id, 'ref_1');
    expect(p.first.$2.id, 'm1');
  });
  test('two real payments with different bank refs are not duplicates', () {
    expect(
        findDuplicates([
          t('ref_a', 85, 'INDIAN RAILWAYS', 'iphone', DateTime(2026, 12, 4, 6, 48)),
          t('ref_b', 85, 'INDIAN RAILWAYS', 'iphone', DateTime(2026, 12, 4, 6, 49)),
        ]),
        isEmpty);
  });
  test('same SMS stored twice without a ref is a duplicate', () {
    expect(
        findDuplicates([
          t('sms_1', 50, 'KOCHI METRO', 'iphone', DateTime(2026, 12, 4, 10)),
          t('sms_h2', 50, 'KOCHI METRO', 'iphone', DateTime(2026, 12, 4, 10, 3)),
        ]).length,
        1);
  });
  test('daily hand-entered fares are not duplicates; different people never are', () {
    expect(
        findDuplicates([
          t('m1', 50, 'AUTO', 'manual', DateTime(2026, 12, 4, 9)),
          t('m2', 50, 'AUTO', 'manual', DateTime(2026, 12, 4, 18)),
          t('ref_x', 300, 'SWIGGY', 'sms', DateTime(2026, 12, 4, 20), who: 'Salil Ibrahim'),
          t('m3', 300, 'SWIGGY', 'manual', DateTime(2026, 12, 4, 20)),
        ]),
        isEmpty);
  });
}
