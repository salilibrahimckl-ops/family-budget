import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

import 'categories.dart';
import 'categorizer.dart';
import 'config.dart';
import 'sms_parser.dart';

/// One spend record, shared by the family.
class Txn {
  final String id;
  final double amount;
  final String payee;
  final String payeeKey;
  final String category;
  final String member;
  final DateTime date;
  final String source; // sms | iphone | manual
  final bool chittiSuggest;
  final String? note;
  final String? paidFrom; // manual payments: bank account id or 'cash'
  final String? account; // SMS payments: account digits the money left from
  final String? raw; // the bank SMS, when it came from one

  Txn.of({
    required this.amount,
    required this.payee,
    required this.category,
    required this.member,
    required this.date,
    this.id = '',
    this.source = 'manual',
    this.note,
  })  : payeeKey = payee.toLowerCase(),
        chittiSuggest = false,
        paidFrom = null,
        account = null,
        raw = null;

  Txn.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
      : id = d.id,
        amount = (d.data()!['amount'] as num).toDouble(),
        payee = d.data()!['payee'] as String? ?? 'Unknown',
        payeeKey = d.data()!['payeeKey'] as String? ?? 'unknown',
        category = d.data()!['category'] as String? ?? kUncategorised,
        member = d.data()!['member'] as String? ?? '?',
        date = (d.data()!['date'] as Timestamp?)?.toDate() ?? DateTime.now(),
        source = d.data()!['source'] as String? ?? 'manual',
        chittiSuggest = d.data()!['chittiSuggest'] as bool? ?? false,
        note = d.data()!['note'] as String?,
        paidFrom = d.data()!['paidFrom'] as String?,
        raw = d.data()!['raw'] as String?,
        account = d.data()!['account'] as String? ?? _accountOf(d.id, d.data()!['raw']);

  // Parsing the SMS is slow-ish; remember the answer per payment.
  static final _acctCache = <String, String?>{};
  static String? _accountOf(String id, Object? raw) {
    if (raw is! String) return null;
    return _acctCache.putIfAbsent(id, () => SmsParser.parseBalance(raw)?.account);
  }
}

/// Money moved into Savings / Chitti through the app.
class SetAside {
  final Map<String, double> byMonth;
  final Map<String, double> byMember;
  const SetAside(this.byMonth, this.byMember);
  double get total => byMonth.values.fold(0.0, (s, v) => s + v);
}

/// A card payment seen only as an OTP SMS, waiting for "did it go through?".
class PendingCard {
  final String id;
  final double amount;
  final String merchant;
  final String? card;
  final String member;
  final DateTime at;
  PendingCard.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
      : id = d.id,
        amount = (d.data()!['amount'] as num).toDouble(),
        merchant = d.data()!['merchant'] as String? ?? 'Card payment',
        card = d.data()!['card'] as String?,
        member = d.data()!['member'] as String? ?? '?',
        at = (d.data()!['at'] as Timestamp?)?.toDate() ?? DateTime.now();
}

/// A bank account's balance, kept up to date from bank SMS.
class BankAccount {
  final String id;
  final String member;
  final String account; // last digits, or 'main'
  final String? label;
  final double? balance;
  final bool exact; // true = printed by the bank / set by you; false = estimated
  final DateTime? balanceAt;
  final List<String> aliases; // other digits seen for the same account (merged)
  final bool ignored; // "stop tracking": hidden and never updated

  BankAccount.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
      : id = d.id,
        member = d.data()!['member'] as String? ?? '?',
        account = d.data()!['account'] as String? ?? 'main',
        label = d.data()!['label'] as String?,
        balance = (d.data()!['balance'] as num?)?.toDouble(),
        exact = d.data()!['exact'] as bool? ?? false,
        balanceAt = (d.data()!['balanceAt'] as Timestamp?)?.toDate(),
        aliases = ((d.data()!['aliases'] as List?) ?? const []).map((e) => '$e').toList(),
        ignored = d.data()!['ignored'] as bool? ?? false;

  /// Same account if the digits match, allowing for banks that show only the
  /// last 3 digits (XXX475) in some SMS and 4 (XX7475) in others.
  bool matches(String digits) {
    bool same(String a, String b) =>
        a == b || (a.length >= 3 && b.length >= 3 && a.substring(a.length - 3) == b.substring(b.length - 3));
    return same(account, digits) || aliases.any((a) => same(a, digits));
  }

  String get title => label ?? (account == 'main' ? 'Bank account' : 'A/c ••$account');
}

/// Money you expect to receive (debt payback, pending stipend…), savings you
/// hold outside the bank accounts (FD, mutual fund, chitti so far…) or gold.
class MoneyItem {
  final String id;
  final String kind; // 'receivable' | 'asset'
  final String title;
  final String member;
  final double amount;
  final DateTime? due;
  final bool received;
  final DateTime? receivedAt;
  final String? note;
  final double grams; // gold only
  final int purity; // gold only: 22 or 24 (carat)
  final bool zakatExclude; // left out of the zakat calculation
  final bool worn; // gold jewellery for regular personal use

  MoneyItem.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
      : id = d.id,
        kind = d.data()!['kind'] as String? ?? 'asset',
        title = d.data()!['title'] as String? ?? '',
        member = d.data()!['member'] as String? ?? '?',
        amount = (d.data()!['amount'] as num?)?.toDouble() ?? 0,
        due = (d.data()!['due'] as Timestamp?)?.toDate(),
        received = d.data()!['received'] as bool? ?? false,
        receivedAt = (d.data()!['receivedAt'] as Timestamp?)?.toDate(),
        note = d.data()!['note'] as String?,
        grams = (d.data()!['grams'] as num?)?.toDouble() ?? 0,
        purity = (d.data()!['purity'] as num?)?.toInt() ?? 22,
        zakatExclude = d.data()!['zakatExclude'] as bool? ?? false,
        worn = d.data()!['worn'] as bool? ?? false;

  bool get isGold => kind == 'gold';
  double get pavan => grams / 8;

  /// Value in rupees; gold uses today's rate per gram for its purity.
  double value(Map<int, double> goldRates) => isGold ? grams * (goldRates[purity] ?? 0) : amount;
}

/// A savings goal (Hajj, house, car…). `saved` is money already earmarked.
class Goal {
  final String id;
  final String title;
  final double target;
  final double saved;
  final DateTime? due;
  final String member; // a name, or 'Family'
  final String iconKey;
  Goal.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
      : id = d.id,
        title = d.data()!['title'] as String? ?? 'Goal',
        target = (d.data()!['target'] as num?)?.toDouble() ?? 0,
        saved = (d.data()!['saved'] as num?)?.toDouble() ?? 0,
        due = (d.data()!['due'] as Timestamp?)?.toDate(),
        member = d.data()!['member'] as String? ?? 'Family',
        iconKey = d.data()!['icon'] as String? ?? 'flag';
  double get progress => target <= 0 ? 0 : (saved / target).clamp(0, 1).toDouble();
  bool get done => target > 0 && saved >= target;
}

/// Monthly budget: amount per category + optional personal limit per member.
class Budget {
  final Map<String, double> categories;
  final Map<String, double> members; // personal spending limit
  final Map<String, double> income; // expected monthly income per person
  const Budget(this.categories, this.members, [this.income = const {}]);

  static Budget fromMap(Map<String, dynamic>? m) {
    Map<String, double> conv(dynamic x) => x is Map
        ? x.map((k, v) => MapEntry(k as String, (v as num).toDouble()))
        : <String, double>{};
    return Budget(conv(m?['categories']), conv(m?['members']), conv(m?['income']));
  }

  Map<String, dynamic> toMap() => {'categories': categories, 'members': members, 'income': income};
}

/// Money that came in (salary, stipend, payback…). `counted` = false for
/// transfers between the two of you, refunds, etc.
class IncomeEntry {
  final String id;
  final double amount;
  final String from;
  final String member;
  final DateTime date;
  final String source; // sms | iphone | manual
  final bool counted;
  final String? note;
  final bool isInterest; // bank interest (riba)
  final bool givenAway; // interest already given away
  final String? account; // account digits the money came into (SMS)
  final bool refund;
  IncomeEntry.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
      : id = d.id,
        amount = (d.data()!['amount'] as num?)?.toDouble() ?? 0,
        from = d.data()!['from'] as String? ?? 'Money in',
        member = d.data()!['member'] as String? ?? '?',
        date = (d.data()!['date'] as Timestamp?)?.toDate() ?? DateTime.now(),
        source = d.data()!['source'] as String? ?? 'manual',
        counted = d.data()!['counted'] as bool? ?? true,
        note = d.data()!['note'] as String?,
        isInterest = d.data()!['kind'] == 'interest',
        givenAway = d.data()!['givenAway'] as bool? ?? false,
        account = d.data()!['account'] as String?,
        refund = (d.data()!['note'] as String? ?? '').startsWith('Refund');
}

/// What was left at the end of a month, before the next month's income.
class Closing {
  final String month; // YYYY-MM
  final DateTime at;
  final bool auto;
  final Map<String, Map<String, double>> members; // name -> {bank, cash, other, gold, goldGrams}
  Closing.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
      : month = d.id,
        at = (d.data()!['at'] as Timestamp?)?.toDate() ?? DateTime.now(),
        auto = d.data()!['auto'] as bool? ?? false,
        members = {
          for (final e in Map<String, dynamic>.from(d.data()!['members'] as Map? ?? {}).entries)
            e.key: {
              for (final f in Map<String, dynamic>.from(e.value as Map).entries)
                f.key: (f.value as num?)?.toDouble() ?? 0
            }
        };
  double total(String key) => members.values.fold(0.0, (s, m) => s + (m[key] ?? 0));
  double get grand => total('bank') + total('cash') + total('other') + total('gold');
}

class Repo {
  Repo(this.familyId, this.myName);
  final String familyId;
  final String myName;

  static FirebaseFirestore get db => FirebaseFirestore.instance;
  DocumentReference<Map<String, dynamic>> get family => db.collection('families').doc(familyId);
  CollectionReference<Map<String, dynamic>> get txns => family.collection('transactions');
  CollectionReference<Map<String, dynamic>> get rules => family.collection('rules');
  CollectionReference<Map<String, dynamic>> get budgets => family.collection('budgets');
  String get myUid => FirebaseAuth.instance.currentUser!.uid;

  // ---------- auth & family ----------

  static Future<User> signIn() async {
    final auth = FirebaseAuth.instance;
    final existing = auth.currentUser ?? await auth.authStateChanges().first;
    if (existing != null) return existing;
    return (await auth.signInAnonymously()).user!;
  }

  static Future<String> createFamily(String familyName, String myName) async {
    final user = await signIn();
    final ref = db.collection('families').doc();
    await ref.set({
      'name': familyName,
      'createdAt': FieldValue.serverTimestamp(),
      'members': {user.uid: myName},
      'adminName': myName, // only this person can use Developer options
      'inboxTokens': {randomToken(): myName},
      'defaultBudget': {
        'categories': {for (final c in kCats) c.id: 0},
        'members': <String, double>{},
      },
    });
    return ref.id;
  }

  static Future<void> joinFamily(String familyId, String myName) async {
    final user = await signIn();
    final ref = db.collection('families').doc(familyId);
    final snap = await ref.get();
    if (!snap.exists) throw Exception('Family not found. Check the invite code.');
    final tokens = Map<String, dynamic>.from(snap.data()!['inboxTokens'] as Map? ?? {});
    final update = <String, dynamic>{'members.${user.uid}': myName};
    if (!tokens.values.contains(myName)) update['inboxTokens.${randomToken()}'] = myName;
    await ref.update(update);
  }

  Stream<DocumentSnapshot<Map<String, dynamic>>> familyStream() => family.snapshots();

  /// Inbox token for this member (used by the iPhone Shortcut).
  Future<String?> myInboxToken() async {
    final snap = await family.get();
    final tokens = Map<String, dynamic>.from(snap.data()?['inboxTokens'] as Map? ?? {});
    for (final e in tokens.entries) {
      if (e.value == myName) return e.key;
    }
    final t = randomToken();
    await family.update({'inboxTokens.$t': myName});
    return t;
  }

  // ---------- budgets ----------

  Stream<Budget> budgetStream(String month) {
    return budgets.doc(month).snapshots().asyncMap((s) async {
      if (s.exists) return Budget.fromMap(s.data());
      final f = await family.get();
      return Budget.fromMap(f.data()?['defaultBudget'] as Map<String, dynamic>?);
    });
  }

  /// [asDefault] = also use these figures for the coming months.
  Future<void> saveBudget(String month, Budget b, {bool asDefault = true}) async {
    if (asDefault) {
      // Months that never saved their own budget follow the default. Freeze
      // the old figures into the months before this one (up to a year back)
      // so changing the default doesn't rewrite their history.
      final old = (await family.get()).data()?['defaultBudget'] as Map<String, dynamic>?;
      if (old != null && month.length >= 7) {
        final y = int.parse(month.substring(0, 4)), m = int.parse(month.substring(5, 7));
        for (var i = 1; i <= 12; i++) {
          final mk = monthKey(DateTime(y, m - i));
          final doc = budgets.doc(mk);
          if ((await doc.get()).exists) break;
          final used = await txns.where('month', isEqualTo: mk).limit(1).get();
          if (used.docs.isEmpty) break;
          await doc.set(old);
        }
      }
    }
    await budgets.doc(month).set(b.toMap());
    if (asDefault) await family.update({'defaultBudget': b.toMap()});
  }

  /// Change one category's budget for [month], keeping everything else.
  Future<void> setCategoryBudget(String month, String catId, double amount, {required bool asDefault}) async {
    final b = await budgetStream(month).first;
    final cats = Map<String, double>.from(b.categories)..[catId] = amount;
    await saveBudget(month, Budget(cats, b.members, b.income), asDefault: asDefault);
  }

  // ---------- transactions ----------

  Stream<List<Txn>> monthTxns(String month) => txns
      .where('month', isEqualTo: month)
      .snapshots()
      .map((q) => q.docs.map(Txn.fromDoc).toList()..sort((a, b) => b.date.compareTo(a.date)));

  /// Turns a bank SMS into a transaction. Safe to call twice for the same SMS:
  /// the id is derived from the UPI reference (or time + amount) and existing
  /// records are never overwritten, so your edits are kept.
  Future<bool> ingestSms(String body,
      {required DateTime receivedAt, required String member, required String source}) async {
    // A payment you already added by hand (e.g. YONO before the SMS came):
    // don't count it twice, and don't take it off the bank balance twice.
    final p0 = SmsParser.parse(body);
    final when0 = p0?.date != null && source == 'iphone' ? _withTime(p0!.date!, receivedAt) : receivedAt;
    final smsId0 = p0 == null
        ? null
        : p0.ref != null
            ? 'ref_${p0.ref}'
            : source == 'iphone'
                ? 'sms_h${_hash(body)}' // same id whichever phone processes it
                : 'sms_${receivedAt.millisecondsSinceEpoch ~/ 60000}_${(p0.amount * 100).round()}';
    final manual = p0 == null ? null : await _matchingManual(p0.amount, when0, member, smsId0!);
    try {
      final info = SmsParser.parseBalance(body);
      if (info != null && info.delta > 0 && DateTime.now().difference(receivedAt).inHours < 48) {
        // First money in of a new month: remember last month's leftovers first.
        // (Only for fresh SMS — an old SMS found by a re-scan would snapshot today's balances.)
        await ensureClosing(monthKey(DateTime(receivedAt.year, receivedAt.month - 1)), before: receivedAt);
      }
      final manualPaidFromBank = manual != null && manual.data()?['paidFrom'] != null && manual.data()?['paidFrom'] != 'cash';
      if (!(manualPaidFromBank && info?.balance == null)) {
        await updateBalance(body, when: receivedAt, member: member);
      }
      if (info != null && info.delta > 0) await _addIncomeFromSms(info, when0, member, source, body);
    } catch (_) {}
    if (manual != null) {
      try {
        await manual.reference.update({'smsMatched': true, 'smsId': smsId0});
      } catch (_) {}
      return false;
    }
    final p = SmsParser.parse(body);
    if (p == null) {
      final otp = SmsParser.parseCardOtp(body);
      if (otp != null) await _addPendingCard(otp, receivedAt, member);
      return false;
    }
    final when = p.date != null && source == 'iphone' ? _withTime(p.date!, receivedAt) : receivedAt;
    final id = p.ref != null
        ? 'ref_${p.ref}'
        : source == 'iphone'
            ? 'sms_h${_hash(body)}'
            : 'sms_${receivedAt.millisecondsSinceEpoch ~/ 60000}_${(p.amount * 100).round()}';

    final ref = txns.doc(id);
    if ((await ref.get()).exists) return false;
    if (await _matchesCardPayment(p.amount, when, member)) return false;

    final key = Categorizer.payeeKey(p.payee, vpa: p.vpa);
    final rule = (await rules.doc(key).get()).data();
    String category;
    var chittiAsk = false;
    if (rule?['category'] != null) {
      category = rule!['category'] as String;
    } else {
      await _loadCats();
      final g = Categorizer.guess(p.payee, vpa: p.vpa);
      category = CatStore.matchKeywords(p.payee, p.vpa) ?? g.category;
      chittiAsk = g.chittiHint;
    }

    final declined = rule?['chittiDeclined'] == true;
    if (category != 'chitti' && !declined) {
      chittiAsk = chittiAsk || await _looksRecurring(key, p.amount, monthKey(when));
    } else {
      chittiAsk = false;
    }

    await db.runTransaction((tx) async {
      final snap = await tx.get(ref);
      if (snap.exists) return;
      tx.set(ref, {
        'amount': p.amount,
        'payee': p.payee,
        'payeeKey': key,
        'vpa': p.vpa,
        'ref': p.ref,
        'category': category,
        'member': member,
        'date': Timestamp.fromDate(when),
        'month': monthKey(when),
        'source': source,
        'account': SmsParser.parseBalance(body)?.account,
        'raw': body.length > 500 ? body.substring(0, 500) : body,
        'chittiSuggest': chittiAsk,
        'createdAt': FieldValue.serverTimestamp(),
      });
    });
    return true;
  }

  bool _catsLoaded = false;
  Future<void> _loadCats() async {
    if (_catsLoaded) return;
    CatStore.apply((await family.get()).data());
    _catsLoaded = true;
  }

  /// The family admin (creator) is the only one who can use Developer options.
  /// Older families without an admin: the first person to turn on developer
  /// mode becomes admin.
  Future<bool> isAdmin({bool claimIfUnset = false}) async {
    final d = (await family.get()).data();
    final admin = d?['adminName'] as String?;
    if (admin == null) {
      if (!claimIfUnset) return false;
      await family.update({'adminName': myName});
      return true;
    }
    return admin == myName;
  }

  // ---------- categories (Developer options) ----------

  /// Create or update a category. Built-ins only store overrides.
  Future<void> saveCat(Cat c, {int? order}) async {
    await family.update({
      'cats.${c.id}': {
        'label': c.label,
        'icon': c.iconKey,
        'color': c.color.toARGB32(),
        'goal': c.goal,
        'hidden': c.hidden,
        'custom': c.custom,
        'keywords': c.keywords,
        if (order != null) 'order': order,
      }
    });
  }

  /// Removes a custom category; its payments move to "To tag".
  Future<void> deleteCat(Cat c) async {
    if (!c.custom) return;
    await family.update({'cats.${c.id}': FieldValue.delete()});
    final used = await txns.where('category', isEqualTo: c.id).get();
    for (final d in used.docs) {
      await d.reference.update({'category': kUncategorised});
    }
    final r = await rules.where('category', isEqualTo: c.id).get();
    for (final d in r.docs) {
      await d.reference.update({'category': FieldValue.delete()});
    }
  }

  /// Restores a built-in category's original name, icon and colour.
  Future<void> resetCat(Cat c) => family.update({'cats.${c.id}': FieldValue.delete()});

  DateTime _withTime(DateTime day, DateTime t) =>
      DateTime(day.year, day.month, day.day, t.hour, t.minute);

  /// Same payee, (almost) the same amount, paid in an earlier month → probably chitti.
  Future<bool> _looksRecurring(String key, double amount, String month) async {
    if (amount < 500 || key == 'unknown') return false;
    final prev = await txns.where('payeeKey', isEqualTo: key).limit(60).get();
    return prev.docs.any((d) {
      final m = d.data();
      return m['month'] != month &&
          m['category'] != kIgnored &&
          ((m['amount'] as num).toDouble() - amount).abs() <= 1;
    });
  }

  /// [paidFrom]: a bank account id, 'cash', or null (don't change any balance).
  Future<void> addManual({
    required double amount,
    required String payee,
    required String category,
    required DateTime date,
    String? note,
    String? paidFrom,
  }) async {
    await txns.add({
      'amount': amount,
      'payee': payee.toUpperCase(),
      'payeeKey': Categorizer.payeeKey(payee),
      'category': category,
      'member': myName,
      'date': Timestamp.fromDate(date),
      'month': monthKey(date),
      'source': 'manual',
      'note': note,
      'paidFrom': paidFrom,
      'chittiSuggest': false,
      'createdAt': FieldValue.serverTimestamp(),
    });
    await _adjustSource(paidFrom, -amount);
  }

  /// Move money out of (negative) or back into (positive) a bank account or cash.
  Future<void> _adjustSource(String? paidFrom, double delta) async {
    if (paidFrom == null || delta == 0) return;
    if (paidFrom == 'cash') {
      final cash = await money.where('kind', isEqualTo: 'cash').where('member', isEqualTo: myName).limit(1).get();
      if (cash.docs.isNotEmpty) await cash.docs.first.reference.update({'amount': FieldValue.increment(delta)});
      return;
    }
    final ref = accounts.doc(paidFrom);
    final snap = await ref.get();
    if (!snap.exists || snap.data()?['balance'] == null) return;
    await ref.update({'balance': FieldValue.increment(delta), 'exact': false});
  }

  /// Change a transaction's category; optionally remember it for this payee
  /// and re-tag that payee's other untagged transactions.
  Future<void> setCategory(Txn t, String category, {bool remember = true}) async {
    await txns.doc(t.id).update({'category': category, 'chittiSuggest': false});
    if (!remember || category == kIgnored || t.payeeKey == 'unknown') return;
    await rules.doc(t.payeeKey).set({'category': category}, SetOptions(merge: true));
    final others = await txns
        .where('payeeKey', isEqualTo: t.payeeKey)
        .where('category', isEqualTo: kUncategorised)
        .get();
    for (final d in others.docs) {
      await d.reference.update({'category': category});
    }
  }

  Future<void> answerChitti(Txn t, bool isChitti) async {
    if (isChitti) {
      await setCategory(t, 'chitti');
      // Earlier payments of the same amount to this payee are chitti too.
      final prev = await txns.where('payeeKey', isEqualTo: t.payeeKey).get();
      for (final d in prev.docs) {
        final a = (d.data()['amount'] as num).toDouble();
        if ((a - t.amount).abs() <= 1 && d.data()['category'] != kIgnored) {
          await d.reference.update({'category': 'chitti', 'chittiSuggest': false});
        }
      }
    } else {
      await txns.doc(t.id).update({'chittiSuggest': false});
      await rules.doc(t.payeeKey).set({'chittiDeclined': true}, SetOptions(merge: true));
    }
  }

  Future<void> updateTxn(Txn t, {double? amount, String? note, String? payee}) async {
    await txns.doc(t.id).update({
      if (amount != null) 'amount': amount,
      if (note != null) 'note': note,
      if (payee != null) 'payee': payee.toUpperCase(),
    });
    if (amount != null && t.paidFrom != null) await _adjustSource(t.paidFrom, t.amount - amount);
  }

  /// Ignored (not deleted) so a later SMS scan doesn't bring it back.
  Future<void> ignore(Txn t) => txns.doc(t.id).update({'category': kIgnored, 'chittiSuggest': false});

  /// Remove the second copy of a payment. Automatic copies are hidden ("not a
  /// spend") so a re-scan can't bring them back; hand-made ones are deleted.
  Future<void> removeDuplicate(Txn dup, Txn keep) async {
    if (keep.category == kUncategorised && dup.category != kUncategorised && dup.category != kIgnored) {
      await txns.doc(keep.id).update({'category': dup.category});
    }
    if (const ['manual', 'quick', 'card', 'adjust'].contains(dup.source)) {
      await txns.doc(dup.id).delete();
      // Give the money back to the account only if the bank SMS didn't
      // already report the real balance.
      final keptHasBalance = keep.raw != null && SmsParser.parseBalance(keep.raw!)?.balance != null;
      if (!keptHasBalance) await _adjustSource(dup.paidFrom, dup.amount);
    } else {
      await txns.doc(dup.id).update({'category': kIgnored, 'chittiSuggest': false, 'note': 'Duplicate'});
    }
  }

  Future<void> delete(Txn t) async {
    await txns.doc(t.id).delete();
    await _adjustSource(t.paidFrom, t.amount); // give the money back
  }

  // ---------- income ----------

  CollectionReference<Map<String, dynamic>> get income => family.collection('income');

  Stream<List<IncomeEntry>> incomeStream(String month) => income
      .where('month', isEqualTo: month)
      .snapshots()
      .map((q) => q.docs.map(IncomeEntry.fromDoc).toList()..sort((a, b) => b.date.compareTo(a.date)));

  Future<void> _addIncomeFromSms(BalanceInfo info, DateTime when, String member, String source, String body) async {
    final who = member.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
    final id = source == 'iphone'
        ? 'in_${who}_h${_hash(body)}'
        : 'in_${who}_${when.millisecondsSinceEpoch ~/ 60000}_${(info.delta * 100).round()}';
    final ref = income.doc(id);
    if ((await ref.get()).exists) return;
    final from = info.payer ?? 'Money in';
    // Money from the other person in the family is a transfer, not income.
    final fam = (await family.get()).data();
    final names = Map<String, dynamic>.from(fam?['members'] as Map? ?? {}).values.cast<String>().toSet();
    final fromLower = from.toLowerCase();
    final internal = names.where((n) => n != member).any((n) {
      final first = n.toLowerCase().split(' ').first;
      return first.length >= 3 && fromLower.contains(first);
    });
    // Money coming back (refunds, failed payments) is not income, and neither is
    // money moved between your own accounts.
    final refund = RegExp(r'refund|reversal|reversed|revers|cashback|failed|returned|chargeback',
            caseSensitive: false)
        .hasMatch('$from $body');
    final myFirst = member.toLowerCase().split(' ').first;
    final own = myFirst.length >= 3 &&
        (fromLower.contains(myFirst) ||
            RegExp(r'self|own a/?c|own account|sweep|fd (?:closure|maturity)|transfer from your', caseSensitive: false)
                .hasMatch(body));
    await ref.set({
      'amount': info.delta,
      'from': from,
      'member': member,
      'date': Timestamp.fromDate(when),
      'month': monthKey(when),
      'source': source,
      // Interest is not income: it is listed separately to be given away.
      'counted': !(internal || refund || own || info.isInterest),
      if (info.isInterest) 'kind': 'interest',
      if (info.isInterest) 'givenAway': false,
      if (info.isInterest) 'note': 'Bank interest — give away to purify savings',
      if (internal) 'note': 'Transfer between you two',
      if (!internal && own && !info.isInterest) 'note': 'Your own transfer — not income',
      if (!internal && !own && refund && !info.isInterest) 'note': 'Refund / reversal — not income',
      'account': info.account,
      'createdAt': FieldValue.serverTimestamp(),
    });
    if (!internal && !own && refund && !info.isInterest) {
      await _applyRefund(IncomeEntry.fromDoc(await ref.get()));
    }
  }

  /// A refund gives money back to the budget: it is recorded as a negative
  /// payment in the same category as the original payment (when found).
  Future<void> _applyRefund(IncomeEntry e) async {
    final id = 'refund_${e.id}';
    final ref = txns.doc(id);
    if ((await ref.get()).exists) return;
    // The original: same person, same amount, within the 45 days before.
    Txn? orig;
    try {
      final q = await txns.where('member', isEqualTo: e.member).where('amount', isEqualTo: e.amount).get();
      for (final d in q.docs) {
        final t = Txn.fromDoc(d);
        final age = e.date.difference(t.date);
        if (age.inMinutes >= 0 && age.inDays <= 45 && t.category != kIgnored) {
          if (orig == null || t.date.isAfter(orig.date)) orig = t;
        }
      }
    } catch (_) {}
    await ref.set({
      'amount': -e.amount,
      'payee': orig != null ? 'REFUND · ${orig.payee}' : 'REFUND',
      'payeeKey': 'refund',
      'category': orig?.category ?? kUncategorised,
      'member': e.member,
      'date': Timestamp.fromDate(e.date),
      'month': monthKey(e.date),
      'source': 'refund',
      'account': e.account,
      'note': 'Money back: added to your budget again',
      'chittiSuggest': false,
      'createdAt': FieldValue.serverTimestamp(),
    });
  }

  /// Catch refunds recorded before this feature (this month and last).
  Future<void> applyPendingRefunds() async {
    final now = DateTime.now();
    for (final mk in [monthKey(now), monthKey(DateTime(now.year, now.month - 1))]) {
      try {
        final q = await income.where('month', isEqualTo: mk).get();
        for (final d in q.docs) {
          final e = IncomeEntry.fromDoc(d);
          if (e.refund && !e.isInterest) await _applyRefund(e);
        }
      } catch (_) {}
    }
  }

  // ---------- spending account & balance correction ----------

  /// Each person's "spending account": the account holding this month's budget money.
  Future<void> setSpendAccount(String member, String? accountId) => family.update({
        FieldPath(['spendAccounts', member]): accountId ?? FieldValue.delete(),
      });

  Future<void> setAutoMatch(String member, bool on) => family.update({FieldPath(['autoMatch', member]): on});

  /// Make the budget's "left to spend" match the spending account's real balance.
  Future<void> addCorrection(String member, double amount, DateTime when) => txns.add({
        'amount': amount,
        'payee': 'BALANCE CORRECTION',
        'payeeKey': 'balance correction',
        'category': kAdjust,
        'member': member,
        'date': Timestamp.fromDate(when),
        'month': monthKey(when),
        'source': 'adjust',
        'note': amount >= 0
            ? 'Spending the app did not see (matched to the bank balance)'
            : 'Money back the app did not see (matched to the bank balance)',
        'chittiSuggest': false,
        'createdAt': FieldValue.serverTimestamp(),
      });

  Future<void> addIncome({required double amount, required String from, required String member, required DateTime date, String? note}) =>
      income.add({
        'amount': amount,
        'from': from,
        'member': member,
        'date': Timestamp.fromDate(date),
        'month': monthKey(date),
        'source': 'manual',
        'counted': true,
        'note': note,
        'createdAt': FieldValue.serverTimestamp(),
      });

  Future<void> setIncomeCounted(IncomeEntry e, bool counted) => income.doc(e.id).update({'counted': counted});

  // ---------- interest (to give away) ----------

  Stream<List<IncomeEntry>> interestStream() => income
      .where('kind', isEqualTo: 'interest')
      .snapshots()
      .map((q) => q.docs.map(IncomeEntry.fromDoc).toList()..sort((a, b) => b.date.compareTo(a.date)));

  Future<void> setGivenAway(IncomeEntry e, bool v) =>
      income.doc(e.id).update({'givenAway': v, 'givenAwayAt': v ? Timestamp.now() : null});

  Future<void> markInterest(IncomeEntry e, bool isInterest) => income.doc(e.id).update({
        'kind': isInterest ? 'interest' : FieldValue.delete(),
        'counted': !isInterest,
        if (isInterest) 'givenAway': false,
      });

  Future<void> addInterest({required double amount, required String member, required DateTime date, String? note}) =>
      income.add({
        'amount': amount,
        'from': 'BANK INTEREST',
        'member': member,
        'date': Timestamp.fromDate(date),
        'month': monthKey(date),
        'source': 'manual',
        'counted': false,
        'kind': 'interest',
        'givenAway': false,
        'note': note,
        'createdAt': FieldValue.serverTimestamp(),
      });

  // ---------- zakat ----------

  /// Family-wide zakat settings + per-person zakat date and debts.
  Future<void> saveZakatSettings(Map<String, dynamic> zakat) => family.update({'zakat': zakat});

  Stream<List<MoneyItem>> zakatPaidStream() => money
      .where('kind', isEqualTo: 'zakatPaid')
      .snapshots()
      .map((q) => q.docs.map(MoneyItem.fromDoc).toList()..sort((a, b) => (b.due ?? DateTime(0)).compareTo(a.due ?? DateTime(0))));

  Future<void> addZakatPaid({required double amount, required String member, required DateTime date, String? note}) =>
      money.add({
        'kind': 'zakatPaid',
        'title': 'Zakat paid',
        'member': member,
        'amount': amount,
        'due': Timestamp.fromDate(date),
        'note': note,
        'received': false,
      });

  Future<void> setMoneyFlags(MoneyItem m, {bool? zakatExclude, bool? worn}) => money.doc(m.id).update({
        if (zakatExclude != null) 'zakatExclude': zakatExclude,
        if (worn != null) 'worn': worn,
      });
  Future<void> deleteIncome(IncomeEntry e) => income.doc(e.id).delete();

  // ---------- month-end leftovers ----------

  CollectionReference<Map<String, dynamic>> get closings => family.collection('closings');

  Stream<List<Closing>> closingsStream() => closings
      .snapshots()
      .map((q) => q.docs.map(Closing.fromDoc).toList()..sort((a, b) => b.month.compareTo(a.month)));

  /// Save what's left now as [month]'s closing, unless one exists already
  /// (or [overwrite]). Uses the current bank balances, cash, other savings and gold.
  Future<void> ensureClosing(String month, {DateTime? before, bool overwrite = false, bool auto = true}) async {
    final ref = closings.doc(month);
    if (!overwrite && (await ref.get()).exists) return;
    final fam = (await family.get()).data();
    final members = <String, Map<String, double>>{};
    Map<String, double> m(String n) => members.putIfAbsent(n, () => {'bank': 0, 'cash': 0, 'other': 0, 'gold': 0, 'goldGrams': 0});
    for (final n in Map<String, dynamic>.from(fam?['members'] as Map? ?? {}).values.cast<String>()) {
      m(n);
    }
    for (final d in (await accounts.get()).docs) {
      final a = BankAccount.fromDoc(d);
      if (a.ignored) continue; // "not a real account" must not count as savings
      if (a.balance != null) m(a.member)['bank'] = m(a.member)['bank']! + a.balance!;
    }
    final rates = goldRatesFrom(fam);
    final auto22 = (fam?['autoGold22'] as num?)?.toDouble();
    for (final d in (await money.get()).docs) {
      final it = MoneyItem.fromDoc(d);
      final x = m(it.member);
      if (it.kind == 'cash') x['cash'] = x['cash']! + it.amount;
      if (it.kind == 'asset') x['other'] = x['other']! + it.amount;
      if (it.isGold) {
        final rate = it.purity == 22 ? (auto22 ?? rates[22] ?? 0) : (rates[24] ?? (auto22 ?? 0) / 0.916);
        x['goldGrams'] = x['goldGrams']! + it.grams;
        x['gold'] = x['gold']! + it.grams * rate;
      }
    }
    await ref.set({
      'members': members,
      'at': Timestamp.fromDate(before ?? DateTime.now()),
      'auto': auto,
    });
  }

  /// Month-end leftovers typed in by hand. [values]: name -> {bank, cash, other, goldGrams}.
  /// Gold is valued at the latest 22K rate.
  Future<void> saveClosingManual(String month, Map<String, Map<String, double>> values) async {
    final fam = (await family.get()).data();
    final rate = (fam?['autoGold22'] as num?)?.toDouble() ?? goldRatesFrom(fam)[22] ?? 0;
    await closings.doc(month).set({
      'members': {
        for (final e in values.entries)
          e.key: {
            'bank': e.value['bank'] ?? 0,
            'cash': e.value['cash'] ?? 0,
            'other': e.value['other'] ?? 0,
            'goldGrams': e.value['goldGrams'] ?? 0,
            'gold': (e.value['goldGrams'] ?? 0) * rate,
          }
      },
      'at': Timestamp.now(),
      'auto': false,
    });
  }

  Future<void> deleteClosing(String month) => closings.doc(month).delete();

  /// Remember the automatic 22K rate so month-end snapshots can value gold.
  Future<void> rememberGoldRate(double rate22) => family.update({'autoGold22': rate22});

  // ---------- card payments seen only as an OTP ----------

  CollectionReference<Map<String, dynamic>> get pending => family.collection('pending');

  Stream<List<PendingCard>> pendingStream() => pending.snapshots().map(
      (q) => q.docs.map(PendingCard.fromDoc).toList()..sort((a, b) => b.at.compareTo(a.at)));

  Future<void> _addPendingCard(CardOtp o, DateTime at, String member) async {
    // One OTP SMS = one pending item, even when re-scanned.
    final id = 'otp_${member.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '')}_${at.millisecondsSinceEpoch ~/ 1000}';
    final ref = pending.doc(id);
    if ((await ref.get()).exists) return;
    // Ignore OTPs we already turned into a payment or dismissed.
    final done = await family.collection('pendingDone').doc(id).get();
    if (done.exists) return;
    await ref.set({
      'amount': o.amount,
      'merchant': o.merchant,
      'card': o.card,
      'member': member,
      'at': Timestamp.fromDate(at),
    });
  }

  /// Bank debit SMS that matches an OTP card payment (same person, same amount,
  /// within 3 hours): drop the pending item, and don't double-count one the
  /// user already confirmed.
  /// A hand-entered payment of the same amount within a day, not yet matched.
  Future<QueryDocumentSnapshot<Map<String, dynamic>>?> _matchingManual(
      double amount, DateTime when, String member, String smsId) async {
    try {
      final q = await txns.where('member', isEqualTo: member).where('source', isEqualTo: 'manual').get();
      // Already matched to this very SMS (a re-scan): still the same payment.
      for (final d in q.docs) {
        if (d.data()['smsId'] == smsId) return d;
      }
      for (final d in q.docs) {
        final x = d.data();
        if (x['smsMatched'] == true) continue;
        final t = Txn.fromDoc(d);
        if ((t.amount - amount).abs() < 0.01 && t.date.difference(when).inHours.abs() <= 36) return d;
      }
    } catch (_) {}
    return null;
  }

  Future<bool> _matchesCardPayment(double amount, DateTime when, String member) async {
    bool near(DateTime t) => t.difference(when).inMinutes.abs() <= 180;
    final p = await pending.where('member', isEqualTo: member).get();
    for (final d in p.docs) {
      final pc = PendingCard.fromDoc(d);
      if ((pc.amount - amount).abs() < 0.01 && near(pc.at)) {
        await family.collection('pendingDone').doc(d.id).set({'by': 'sms'});
        await d.reference.delete();
        return false; // let the real SMS create the payment
      }
    }
    // Card payments confirmed by hand, and quick entries typed after closing
    // GPay, already stand for this payment.
    final card = await txns.where('member', isEqualTo: member).where('source', whereIn: ['card', 'quick']).get();
    return card.docs.any((d) {
      final t = Txn.fromDoc(d);
      return (t.amount - amount).abs() < 0.01 && near(t.date);
    });
  }

  Future<void> confirmCard(PendingCard pc, bool wentThrough) async {
    if (wentThrough) {
      await _loadCats();
      final key = Categorizer.payeeKey(pc.merchant);
      final rule = (await rules.doc(key).get()).data();
      final category = rule?['category'] as String? ??
          CatStore.matchKeywords(pc.merchant, null) ??
          Categorizer.guess(pc.merchant).category;
      await txns.doc('card_${pc.id}').set({
        'amount': pc.amount,
        'payee': pc.merchant,
        'payeeKey': key,
        'category': category,
        'member': pc.member,
        'date': Timestamp.fromDate(pc.at),
        'month': monthKey(pc.at),
        'source': 'card',
        'note': pc.card != null ? 'Card ••${pc.card}' : 'Card payment',
        'chittiSuggest': false,
        'createdAt': FieldValue.serverTimestamp(),
      });
    }
    await family.collection('pendingDone').doc(pc.id).set({'by': wentThrough ? 'yes' : 'no'});
    await pending.doc(pc.id).delete();
  }

  // ---------- bank balances ----------

  CollectionReference<Map<String, dynamic>> get accounts => family.collection('accounts');

  Stream<List<BankAccount>> accountsStream() => accounts.snapshots().map((q) =>
      q.docs.map(BankAccount.fromDoc).where((a) => !a.ignored).toList()..sort((a, b) => a.member.compareTo(b.member)));

  /// Which account a bank SMS is about. Never invents a second account for the
  /// same number; SMS without an account number go to the person's only
  /// account, or are skipped when they have several (ambiguous).
  Future<DocumentReference<Map<String, dynamic>>?> _resolveAccount(String member, String digits) async {
    final mine = (await accounts.where('member', isEqualTo: member).get()).docs;
    if (digits != 'main') {
      for (final d in mine) {
        final a = BankAccount.fromDoc(d);
        if (a.account != 'main' && a.matches(digits)) return a.ignored ? null : d.reference;
      }
      return accounts.doc(_acctId(member, digits));
    }
    final active = mine.map(BankAccount.fromDoc).where((a) => !a.ignored).toList();
    if (active.length == 1) return accounts.doc(active.first.id);
    if (active.isEmpty) return accounts.doc(_acctId(member, 'main'));
    return null;
  }

  /// "Same account as…": fold [from] into [into] and remove [from].
  Future<void> mergeAccounts(BankAccount from, BankAccount into) async {
    await accounts.doc(into.id).update({
      'aliases': FieldValue.arrayUnion([if (from.account != 'main') from.account, ...from.aliases]),
    });
    await accounts.doc(from.id).delete();
  }

  /// Stop tracking an account: hidden everywhere and never recreated.
  Future<void> ignoreAccount(BankAccount a) => accounts.doc(a.id).set({'ignored': true}, SetOptions(merge: true));

  static String _acctId(String member, String account) =>
      '${member.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '')}_$account';

  /// Uses the balance printed in a bank SMS when there is one (exact);
  /// otherwise adjusts the last known balance by the amount debited/credited
  /// (estimated). SMS older than the last one applied are ignored, so
  /// re-scans never double-count.
  Future<void> updateBalance(String body, {required DateTime when, required String member}) async {
    final info = SmsParser.parseBalance(body);
    if (info == null) return;
    final ref = await _resolveAccount(member, info.account);
    if (ref == null) return;
    await db.runTransaction((tx) async {
      final snap = await tx.get(ref);
      final d = snap.data();
      final last = (d?['lastAppliedMs'] as num?)?.toInt() ?? 0;
      if (when.millisecondsSinceEpoch <= last) return;
      double? balance;
      bool exact;
      if (info.balance != null) {
        balance = info.balance;
        exact = true;
      } else if (d?['balance'] != null) {
        balance = (d!['balance'] as num).toDouble() + info.delta;
        exact = false;
      } else {
        balance = null; // no starting point yet: shown as "set balance"
        exact = false;
      }
      tx.set(
          ref,
          {
            'member': member,
            if (d == null) 'account': info.account,
            'balance': balance,
            'exact': exact,
            'balanceAt': Timestamp.fromDate(when),
            'lastAppliedMs': when.millisecondsSinceEpoch,
          },
          SetOptions(merge: true));
    });
  }

  /// Set the balance by hand (e.g. from the bank app) and/or rename the account.
  Future<void> setAccount(BankAccount a, {double? balance, String? label}) async {
    final now = DateTime.now();
    await accounts.doc(a.id).set({
      if (balance != null) ...{
        'balance': balance,
        'exact': true,
        'balanceAt': Timestamp.fromDate(now),
        'lastAppliedMs': now.millisecondsSinceEpoch,
      },
      if (label != null) 'label': label.isEmpty ? FieldValue.delete() : label,
    }, SetOptions(merge: true));
  }

  Future<void> addAccount(String label, double balance) async {
    final now = DateTime.now();
    final acct = 'm${now.millisecondsSinceEpoch % 100000}';
    await accounts.doc(_acctId(myName, acct)).set({
      'member': myName,
      'account': acct,
      'label': label,
      'balance': balance,
      'exact': true,
      'balanceAt': Timestamp.fromDate(now),
      'lastAppliedMs': now.millisecondsSinceEpoch,
    });
  }

  Future<void> deleteAccount(BankAccount a) => accounts.doc(a.id).delete();

  // ---------- money to receive & other savings ----------

  CollectionReference<Map<String, dynamic>> get money => family.collection('money');

  Stream<List<MoneyItem>> moneyStream() => money.snapshots().map((q) => q.docs.map(MoneyItem.fromDoc).toList()
    ..sort((a, b) => (a.due ?? DateTime(2100)).compareTo(b.due ?? DateTime(2100))));

  Future<void> saveMoney({
    String? id,
    required String kind,
    required String title,
    required String member,
    required double amount,
    DateTime? due,
    String? note,
    double? grams,
    int? purity,
  }) async {
    final data = <String, dynamic>{
      'kind': kind,
      'title': title,
      'member': member,
      'amount': amount,
      if (grams != null) 'grams': grams,
      if (purity != null) 'purity': purity,
      'due': due == null ? null : Timestamp.fromDate(due),
      'note': note,
      'updatedAt': FieldValue.serverTimestamp(),
    };
    if (id == null) {
      await money.add({...data, 'received': false});
    } else {
      await money.doc(id).set(data, SetOptions(merge: true));
    }
  }

  Future<void> setReceived(MoneyItem m, bool received) => money.doc(m.id).update({
        'received': received,
        'receivedAt': received ? Timestamp.now() : null,
      });

  Future<void> deleteMoney(MoneyItem m) => money.doc(m.id).delete();

  /// Today's gold rate per gram, by purity (22K / 24K), shared by the family.
  Map<int, double> goldRatesFrom(Map<String, dynamic>? familyData) {
    final r = familyData?['goldRates'];
    if (r is! Map) return {};
    return {
      for (final e in r.entries)
        if (int.tryParse('${e.key}') != null && e.value is num) int.parse('${e.key}'): (e.value as num).toDouble()
    };
  }

  Future<void> setGoldRates(double? r22, double? r24) => family.update({
        if (r22 != null) 'goldRates.22': r22,
        if (r24 != null) 'goldRates.24': r24,
        'goldRatesAt': FieldValue.serverTimestamp(),
      });

  /// Savings + chitti paid (all months), by month and by person.
  Stream<SetAside> setAsideStream() => txns
      .where('category', whereIn: [
        for (final c in CatStore.all)
          if (c.goal) c.id
      ].take(30).toList())
      .snapshots()
      .map((q) {
        final byMonth = <String, double>{};
        final byMember = <String, double>{};
        for (final d in q.docs) {
          final a = (d.data()['amount'] as num?)?.toDouble() ?? 0;
          final mk = d.data()['month'] as String? ?? '';
          final who = d.data()['member'] as String? ?? '?';
          byMonth[mk] = (byMonth[mk] ?? 0) + a;
          byMember[who] = (byMember[who] ?? 0) + a;
        }
        return SetAside(byMonth, byMember);
      });

  // ---------- iPhone inbox ----------

  /// Messages posted by the iPhone Shortcut land in
  /// families/{id}/inbox/{token}/items. Any family phone that is open
  /// turns them into transactions and removes them.
  Future<int> processInbox() async {
    final snap = await family.get();
    final tokens = Map<String, dynamic>.from(snap.data()?['inboxTokens'] as Map? ?? {});
    var added = 0;
    for (final e in tokens.entries) {
      final member = e.value as String;
      final items = await family.collection('inbox').doc(e.key).collection('items').get();
      for (final d in items.docs) {
        final raw = d.data()['text'];
        final text = raw is String ? raw.trim() : '';
        // Claim the item: whichever phone deletes it first processes it. The
        // "seen" mark (by content) also drops the same SMS forwarded twice.
        final seen = text.isEmpty || text.startsWith('QUICK|')
            ? null
            : family.collection('seen').doc('${e.key}_${_hash(text)}');
        bool mine;
        try {
          mine = await FirebaseFirestore.instance.runTransaction((tx) async {
            final cur = await tx.get(d.reference);
            if (!cur.exists) return false; // the other phone took it
            if (seen != null && (await tx.get(seen)).exists) {
              tx.delete(d.reference);
              return false; // duplicate forward
            }
            if (seen != null) tx.set(seen, {'at': FieldValue.serverTimestamp()});
            tx.delete(d.reference);
            return true;
          });
        } catch (_) {
          continue; // try again on the next sync
        }
        if (!mine || text.isEmpty) continue;
        try {
          if (text.startsWith('QUICK|')) {
            if (await _addQuick(text, member)) added++;
          } else {
            final ok = await ingestSms(text, receivedAt: DateTime.now(), member: member, source: 'iphone');
            if (ok) added++;
            final understood = ok || SmsParser.parse(text) != null || SmsParser.parseBalance(text) != null;
            await _logForward(e.key, member, text, understood);
          }
        } catch (_) {
          // Processing failed (e.g. offline): put the SMS back so it is not lost.
          try {
            if (seen != null) await seen.delete();
            await d.reference.set({'text': text});
          } catch (_) {}
        }
      }
    }
    return added;
  }

  /// Forwarding monitor for iPhones: when the last SMS arrived, how many this
  /// month, and the ones the app could not read (OTP messages are never kept).
  Future<void> _logForward(String token, String member, String text, bool understood) async {
    final now = DateTime.now();
    try {
      await family.update({
        FieldPath(['inboxStats', token, 'lastAt']): FieldValue.serverTimestamp(),
        FieldPath(['inboxStats', token, 'member']): member,
        FieldPath(['inboxStats', token, 'm_${monthKey(now)}']): FieldValue.increment(1),
      });
      if (!understood && !RegExp(r'\botp\b|one.?time password', caseSensitive: false).hasMatch(text)) {
        await family.collection('unread').add({
          'text': text.length > 400 ? text.substring(0, 400) : text,
          'member': member,
          'at': FieldValue.serverTimestamp(),
        });
      }
    } catch (_) {}
  }

  Stream<List<({String text, String member, DateTime at, String id})>> unreadStream() => family
      .collection('unread')
      .snapshots()
      .map((q) => q.docs
          .map((d) => (
                id: d.id,
                text: d.data()['text'] as String? ?? '',
                member: d.data()['member'] as String? ?? '?',
                at: (d.data()['at'] as Timestamp?)?.toDate() ?? DateTime.now(),
              ))
          .toList()
        ..sort((a, b) => b.at.compareTo(a.at)));

  Future<void> clearUnread(String id) => family.collection('unread').doc(id).delete();

  // ---------- goals ----------

  CollectionReference<Map<String, dynamic>> get goals => family.collection('goals');

  Stream<List<Goal>> goalsStream() => goals.snapshots().map((q) => q.docs.map(Goal.fromDoc).toList()
    ..sort((a, b) {
      if (a.done != b.done) return a.done ? 1 : -1;
      final ad = a.due ?? DateTime(9999), bd = b.due ?? DateTime(9999);
      return ad.compareTo(bd);
    }));

  Future<void> saveGoal({
    String? id,
    required String title,
    required double target,
    required double saved,
    DateTime? due,
    required String member,
    required String iconKey,
  }) async {
    final data = {
      'title': title,
      'target': target,
      'saved': saved,
      'due': due == null ? null : Timestamp.fromDate(due),
      'member': member,
      'icon': iconKey,
      if (id == null) 'createdAt': FieldValue.serverTimestamp(),
    };
    if (id == null) {
      await goals.add(data);
    } else {
      await goals.doc(id).set(data, SetOptions(merge: true));
    }
  }

  Future<void> addToGoal(Goal g, double delta) => goals.doc(g.id).update({
        'saved': FieldValue.increment(delta),
        'log': FieldValue.arrayUnion([
          {'amount': delta, 'by': myName, 'at': Timestamp.now()}
        ]),
      });

  Future<void> deleteGoal(Goal g) => goals.doc(g.id).delete();

  /// "QUICK|amount|what|date" from the iPhone Shortcut that runs when GPay is
  /// closed. Skipped when a bank SMS already recorded the same amount nearby.
  Future<bool> _addQuick(String text, String member) async {
    final parts = text.split('|');
    final amount = double.tryParse(parts.length > 1 ? parts[1].replaceAll(RegExp(r'[^0-9.]'), '') : '');
    if (amount == null || amount <= 0) return false;
    var what = parts.length > 2 ? parts[2].trim() : '';
    if (what.isEmpty) what = 'GPay';
    final now = DateTime.now();
    var when = parts.length > 3 ? DateTime.tryParse(parts[3].trim())?.toLocal() : null;
    if (when == null || when.isAfter(now)) when = now;
    final near = await txns.where('member', isEqualTo: member).where('month', isEqualTo: monthKey(when)).get();
    if (near.docs.any((d) {
      final t = Txn.fromDoc(d);
      return (t.amount - amount).abs() < 0.01 && t.date.difference(when!).inMinutes.abs() <= 180;
    })) return false;
    await _loadCats();
    final key = Categorizer.payeeKey(what);
    final rule = (await rules.doc(key).get()).data();
    final category = rule?['category'] as String? ??
        CatStore.matchKeywords(what, null) ??
        Categorizer.guess(what).category;
    await txns.add({
      'amount': amount,
      'payee': what.toUpperCase(),
      'payeeKey': key,
      'category': category,
      'member': member,
      'date': Timestamp.fromDate(when),
      'month': monthKey(when),
      'source': 'quick',
      'note': 'Typed after closing GPay',
      'chittiSuggest': false,
      'createdAt': FieldValue.serverTimestamp(),
    });
    return true;
  }

  /// A bank SMS pasted by hand on the iPhone. Returns 1 = payment added,
  /// 0 = balance / income only, -1 = already seen or not a bank SMS.
  Future<int> ingestPasted(String text) async {
    final p = SmsParser.parse(text);
    final b = SmsParser.parseBalance(text);
    if (p == null && b == null) return -1;
    final member = myName;
    final token = await myInboxToken() ?? 'paste';
    final seen = family.collection('seen').doc('${token}_${_hash(text)}');
    if ((await seen.get()).exists) return -1;
    await seen.set({'at': FieldValue.serverTimestamp()});
    final d = SmsParser.parseDate(text);
    final now = DateTime.now();
    final when = d == null || d.isAfter(now) ? now : DateTime(d.year, d.month, d.day, 12);
    final ok = await ingestSms(text, receivedAt: when, member: member, source: 'iphone');
    return ok ? 1 : (p == null ? 0 : -1);
  }

  /// Short stable hash of an SMS, ignoring spacing. Uses 32-bit maths only, so
  /// the Android app and the iPhone web app produce the same value.
  static String _hash(String text) {
    var a = 0x811c9dc5, b = 5381;
    for (final c in text.replaceAll(RegExp(r'\s+'), ' ').trim().codeUnits) {
      a = ((a ^ c) & 0xffffffff);
      a = ((((a & 0xff) << 24) & 0xffffffff) + a * 0x193) % 0x100000000; // FNV-1a prime = 2^24 + 0x193
      b = (b * 33 + c) % 0x100000000; // djb2
    }
    return '${a.toRadixString(36)}${b.toRadixString(36)}';
  }
}
