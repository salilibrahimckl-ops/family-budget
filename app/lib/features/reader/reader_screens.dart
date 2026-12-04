import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show ScrollDirection;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:scrollable_positioned_list/scrollable_positioned_list.dart';

import '../../core/design/quran_text.dart';
import '../../core/design/tokens.dart';
import '../../core/l10n/l10n.dart';
import '../../core/quran/quran_providers.dart';
import '../../core/quran/quran_repository.dart';
import '../../core/widgets/widgets.dart';
import '../audio/audio_widgets.dart';
import '../memorisation/engine/srs.dart';
import '../memorisation/progress_controller.dart';

/// Surah index with memorisation progress per Surah.
class SurahListScreen extends ConsumerWidget {
  const SurahListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final quran = ref.watch(quranProvider);
    final progress = ref.watch(progressProvider).valueOrNull;
    if (quran == null) return Scaffold(body: Center(child: Text(l.quranMissingTitle)));
    final t = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: Text(l.navQuran), actions: [
        IconButton(
          tooltip: l.goToSurahAyah,
          icon: const Icon(Icons.travel_explore),
          onPressed: () => _goTo(context, quran),
        ),
      ]),
      body: ListView.separated(
        itemCount: quran.surahs.length,
        separatorBuilder: (_, __) => const Divider(height: 1),
        itemBuilder: (context, i) {
          final s = quran.surahs[i];
          final done = progress == null
              ? 0
              : quran.surah(s.number).where((a) => progress.records[a.id]?.isMemorised ?? false).length;
          return ListTile(
            leading: CircleAvatar(
              backgroundColor: scheme.primaryContainer,
              child: Text('${s.number}', style: t.labelLarge?.copyWith(color: scheme.onPrimaryContainer)),
            ),
            title: Text(s.nameTransliterated),
            subtitle: Text(done == 0
                ? l.surahMeta(s.ayahCount, s.revelation == 'makkah' ? l.makki : l.madani)
                : l.surahProgress(done, s.ayahCount)),
            trailing: Text(s.nameArabic,
                textDirection: TextDirection.rtl, style: const TextStyle(fontFamily: HFonts.quran, fontSize: 22)),
            onTap: () => context.push('/quran/${s.number}'),
          );
        },
      ),
    );
  }
}

/// Asks for "2:255" (or just a Surah number) and opens it at that Ayah.
Future<void> _goTo(BuildContext context, QuranRepository quran) async {
  final l = context.l10n;
  final ctl = TextEditingController();
  String? error;
  final target = await showDialog<(int, int)>(
    context: context,
    builder: (ctx) => StatefulBuilder(builder: (ctx, setState) {
      void submit() {
        final parts = ctl.text.trim().split(RegExp(r'[:\s.\-/]+')).where((x) => x.isNotEmpty).toList();
        final su = parts.isNotEmpty ? int.tryParse(parts[0]) : null;
        final ay = parts.length > 1 ? int.tryParse(parts[1]) : 1;
        if (su == null || su < 1 || su > 114 || ay == null || ay < 1 || ay > quran.surahInfo(su).ayahCount) {
          setState(() => error = l.goToHint);
          return;
        }
        Navigator.pop(ctx, (su, ay));
      }

      return AlertDialog(
        title: Text(l.goToSurahAyah),
        content: TextField(
          controller: ctl,
          autofocus: true,
          keyboardType: TextInputType.text,
          onSubmitted: (_) => submit(),
          decoration: InputDecoration(hintText: l.goToHint, errorText: error),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(MaterialLocalizations.of(ctx).cancelButtonLabel)),
          FilledButton(onPressed: submit, child: Text(l.goLabel)),
        ],
      );
    }),
  );
  if (target != null && context.mounted) context.push('/quran/${target.$1}?ayah=${target.$2}');
}

/// One Surah, Ayah by Ayah, with memorisation status, a "memorise this Surah" action and
/// a quick jump to any Ayah.
class SurahScreen extends ConsumerStatefulWidget {
  const SurahScreen({super.key, required this.surah, this.initialAyah});
  final int surah;
  final int? initialAyah;

  @override
  ConsumerState<SurahScreen> createState() => _SurahScreenState();
}

class _SurahScreenState extends ConsumerState<SurahScreen> {
  final _items = ItemScrollController();
  int? _highlight;
  bool _fabSmall = false;

  @override
  void initState() {
    super.initState();
    final a = widget.initialAyah;
    if (a != null && a > 1) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _jump(a, animate: false));
    }
  }

  void _jump(int ayah, {bool animate = true}) {
    if (!_items.isAttached) return;
    // Item 0 is the Surah heading, so Ayah n is item n.
    if (animate) {
      _items.scrollTo(index: ayah, duration: const Duration(milliseconds: 450), curve: Curves.easeOutCubic, alignment: 0.02);
    } else {
      _items.jumpTo(index: ayah, alignment: 0.02);
    }
    setState(() => _highlight = ayah);
    Future.delayed(const Duration(seconds: 2), () {
      if (mounted && _highlight == ayah) setState(() => _highlight = null);
    });
  }

  Future<void> _pickAyah(int count) async {
    final l = context.l10n;
    final picked = await showModalBottomSheet<int>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => _AyahPicker(count: count, title: l.goToAyah),
    );
    if (picked != null) _jump(picked);
  }

  @override
  Widget build(BuildContext context) {
    final surah = widget.surah;
    final l = context.l10n;
    final quran = ref.watch(quranProvider);
    final progress = ref.watch(progressProvider).valueOrNull;
    if (quran == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    final info = quran.surahInfo(surah);
    final ayahs = quran.surah(surah);
    final now = DateTime.now();
    final firstNotMemorised = ayahs.where((a) => !(progress?.records[a.id]?.isMemorised ?? false)).firstOrNull;
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: Text('${info.number}. ${info.nameTransliterated}'),
        actions: [
          IconButton(
            tooltip: l.goToAyah,
            icon: const Icon(Icons.format_list_numbered),
            onPressed: () => _pickAyah(ayahs.length),
          ),
          IconButton(
            tooltip: l.sectionTitle,
            icon: const Icon(Icons.record_voice_over),
            onPressed: () => context.push('/recite/${info.number}?from=1&to=${info.ayahCount < 10 ? info.ayahCount : 10}'),
          ),
          const SpeedMenuButton(),
          Padding(padding: const EdgeInsets.only(right: HSpace.s), child: PlayAyahButton(ayahs: ayahs)),
        ],
      ),
      floatingActionButton: firstNotMemorised == null
          ? null
          : FloatingActionButton.extended(
              isExtended: !_fabSmall,
              icon: const Icon(Icons.psychology_alt_outlined),
              label: Text(l.memoriseThisSurah),
              onPressed: () async {
                await ref.read(progressProvider.notifier).setFocusSurah(surah);
                if (context.mounted) context.push('/lesson/${firstNotMemorised.id}');
              },
            ),
      body: NotificationListener<UserScrollNotification>(
        // Shrink the "Memorise" button while reading so it doesn't cover the text.
        onNotification: (n) {
          final small = n.direction == ScrollDirection.reverse ? true : (n.direction == ScrollDirection.forward ? false : _fabSmall);
          if (small != _fabSmall) setState(() => _fabSmall = small);
          return false;
        },
        child: ScrollablePositionedList.builder(
          itemScrollController: _items,
          padding: const EdgeInsets.fromLTRB(HSpace.m, HSpace.m, HSpace.m, 96),
          itemCount: ayahs.length + 1,
          itemBuilder: (context, i) {
            if (i == 0) {
              return Padding(
                padding: const EdgeInsets.only(bottom: HSpace.m),
                child: Column(children: [
                  Text(info.nameArabic,
                      textDirection: TextDirection.rtl,
                      style: const TextStyle(fontFamily: HFonts.quran, fontSize: 34)),
                  Text(info.nameEnglish, style: Theme.of(context).textTheme.bodyMedium),
                  const SizedBox(height: HSpace.s),
                  BasmalaText(info),
                  if (ayahs.length > 10) ...[
                    const SizedBox(height: HSpace.s),
                    OutlinedButton.icon(
                      icon: const Icon(Icons.format_list_numbered),
                      label: Text(l.goToAyah),
                      onPressed: () => _pickAyah(ayahs.length),
                    ),
                  ],
                ]),
              );
            }
            final a = ayahs[i - 1];
            final rec = progress?.records[a.id];
            final status = rec == null ? MemoStatus.newAyah : deriveStatus(rec, now);
            return AnimatedContainer(
              duration: const Duration(milliseconds: 400),
              margin: const EdgeInsets.only(bottom: HSpace.s),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: _highlight == a.ayah ? scheme.primary : Colors.transparent, width: 2),
              ),
              child: LearningCard(
                onTap: () => context.push('/lesson/${a.id}'),
                title: '${a.surah}:${a.ayah}',
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  if (status != MemoStatus.newAyah) StatusChip(status),
                  const SizedBox(width: HSpace.s),
                  PlayAyahButton(ayahs: [a]),
                ]),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  QuranText(a, showNumber: true, textAlign: TextAlign.right),
                  TranslationsBlock(ayah: a, compact: true),
                  ExplanationBlock(ayah: a),
                ]),
              ),
            );
          },
        ),
      ),
    );
  }
}

/// A grid of Ayah numbers, plus a box to type one: tap a number to go straight to it.
class _AyahPicker extends StatefulWidget {
  const _AyahPicker({required this.count, required this.title});
  final int count;
  final String title;

  @override
  State<_AyahPicker> createState() => _AyahPickerState();
}

class _AyahPickerState extends State<_AyahPicker> {
  final _text = TextEditingController();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _go() {
    final n = int.tryParse(_text.text.trim());
    if (n != null && n >= 1 && n <= widget.count) Navigator.pop(context, n);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final h = MediaQuery.of(context).size.height;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SizedBox(
        height: h * 0.7,
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(HSpace.m, 0, HSpace.m, HSpace.s),
            child: Row(children: [
              Expanded(child: Text(widget.title, style: Theme.of(context).textTheme.titleMedium)),
              SizedBox(
                width: 140,
                child: TextField(
                  controller: _text,
                  keyboardType: TextInputType.number,
                  textInputAction: TextInputAction.go,
                  onSubmitted: (_) => _go(),
                  decoration: InputDecoration(
                    isDense: true,
                    hintText: l.ayahRangeHint(widget.count),
                    suffixIcon: IconButton(icon: const Icon(Icons.arrow_forward), onPressed: _go),
                  ),
                ),
              ),
            ]),
          ),
          Expanded(
            child: GridView.builder(
              padding: const EdgeInsets.all(HSpace.m),
              gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                  maxCrossAxisExtent: 64, mainAxisSpacing: HSpace.s, crossAxisSpacing: HSpace.s),
              itemCount: widget.count,
              itemBuilder: (_, i) => FilledButton.tonal(
                style: FilledButton.styleFrom(padding: EdgeInsets.zero),
                onPressed: () => Navigator.pop(context, i + 1),
                child: Text('${i + 1}'),
              ),
            ),
          ),
        ]),
      ),
    );
  }
}
