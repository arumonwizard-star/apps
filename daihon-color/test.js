// node daihon-color/test.js
const { plan } = require('./src/core.js'), A = require('assert');
const seg = (a, b, r) => plan(a.join('\n'), b.join('\n'), r).map((o) => o[4]);
const base = ['半田\t\tおはようございます。', '成瀬\t\tあ、おう。そうだね。今日はいい天気だし稽古場まで来るのは初めてだね。', 'みのり\t\t帰ってください。', '須藤\t\tはい。', '成瀬\t\t素直だな。', '半田\t\tお疲れ様でした。'];
A.deepEqual(seg(base, base), []);
A.deepEqual(seg(base, base.map((s) => s.replace('ください', 'もらえます'))), ['もらえます']);
A.deepEqual(seg(base, [...base.slice(0, 4), 'みのり\t\t一番怖い。', ...base.slice(4)]), ['みのり\t\t一番怖い。']);
A.deepEqual(seg(base, [...base.slice(0, 4), ...[1, 2, 3, 4, 5, 6, 7].map((n) => '芳郎\t\t新しい場面の' + n + '行目。'), ...base.slice(4)]), []);
A.deepEqual(seg(base, [base[0], '成瀬\t\tあ、おう。そうだね。(落ち込む)', '\t\t今日はいい天気だし稽古場まで来るのは初めてだね。', ...base.slice(2)]), ['(落ち込む)']);
A.deepEqual(seg(['ペガサス瞳\tウケる。'], ['パピヨン瞳\tウケる。'], [['ペガサス瞳', 'パピヨン瞳']]), []);
console.log('OK');
