import assert from "node:assert";
import fs from "node:fs";
import { rank, parseIcs, hit, split } from "../public/logic.js";
import ICAL from "../public/ical.js";
const v = (f) => Array.from({ length: 48 }, (_, i) => f(i * 30)).join("");
const span = (a, b, x = 2) => v((m) => (m >= a * 60 && m < b * 60 ? x : 0));
const D = "2027-01-08", E = "2027-01-09";
const ev = { mode: "paint", dates: [D, E], start: 540, end: 1320, need: 120, members: ["A", "B", "C"], required: [] };
const ans = [{ name: "A", v: { [D]: span(10, 18), [E]: span(9, 12) } }, { name: "B", v: { [D]: span(13, 22) } }, { name: "C", v: { [D]: span(15, 20, 1), [E]: span(9, 22) } }];
let r = rank(ev, ans);
assert.deepEqual([r[0].d, r[0].s, r[0].e, r[0].ok.length, r[0].maybe], [D, 900, 1080, 3, ["C"]]);
r = rank({ ...ev, need: 240 }, ans); assert(r.every((x) => x.ok.length < 3 && x.e - x.s >= 240));
r = rank({ ...ev, required: ["B"] }, ans); assert(r.length && r.every((x) => x.ok.includes("B")));
assert.equal(rank(ev, []).length, 0);
const slots = [{ d: D, s: 600, e: 720 }, { d: E, s: 600, e: 720 }];
r = rank({ mode: "choice", slots, members: [], required: [] }, [{ name: "A", v: { [`${D}_600_720`]: "1", [`${E}_600_720`]: "2" } }]); assert.equal(r[0].d, E);
const tz = `BEGIN:VTIMEZONE\r\nTZID:Asia/Tokyo\r\nBEGIN:STANDARD\r\nTZOFFSETFROM:+0900\r\nTZOFFSETTO:+0900\r\nTZNAME:JST\r\nDTSTART:19700101T000000\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n`;
const one = (s) => `BEGIN:VEVENT\r\n${s}\r\nEND:VEVENT\r\n`;
const ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" + tz +
  one("UID:1\r\nSUMMARY:バイト\r\nDTSTART;TZID=Asia/Tokyo:20200103T180000\r\nDTEND;TZID=Asia/Tokyo:20200103T210000\r\nRRULE:FREQ=WEEKLY;BYDAY=FR\r\nEXDATE;TZID=Asia/Tokyo:20270115T180000") +
  one("UID:1\r\nSUMMARY:バイト変更\r\nRECURRENCE-ID;TZID=Asia/Tokyo:20270122T180000\r\nDTSTART;TZID=Asia/Tokyo:20270123T100000\r\nDTEND;TZID=Asia/Tokyo:20270123T110000") +
  one("UID:2\r\nSUMMARY:夜\r\nDTSTART:20270109T140000Z\r\nDTEND:20270109T170000Z") +
  one("UID:3\r\nSUMMARY:誕生日\r\nTRANSP:TRANSPARENT\r\nDTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270111") +
  one("UID:4\r\nSUMMARY:取消\r\nSTATUS:CANCELLED\r\nDTSTART:20270111T000000Z\r\nDTEND:20270111T030000Z") + "END:VCALENDAR";
for (const TZ of ["Asia/Tokyo", "America/New_York"]) {
  process.env.TZ = TZ;
  const b = parseIcs(ICAL, ics, "2027-01-08", "2027-01-31"), at = (d) => b.filter((x) => x.d === d).map((x) => [x.t, x.s, x.e, x.busy]);
  assert.deepEqual(at("2027-01-08"), [["バイト", 1080, 1260, true]]);
  assert.deepEqual(at("2027-01-15"), []); assert.deepEqual(at("2027-01-22"), []);
  assert.deepEqual(at("2027-01-23"), [["バイト変更", 600, 660, true]]);
  assert.deepEqual(at("2027-01-09"), [["夜", 1380, 1440, true]]);
  assert.deepEqual(at("2027-01-10").sort(), [["夜", 0, 120, true], ["誕生日", 0, 1440, false]].sort());
  assert.deepEqual(at("2027-01-11"), []);
  assert(hit(b, "2027-01-08", 1050, 1110) && !hit(b, "2027-01-08", 1260, 1290) && !hit(b, "2027-01-10", 600, 660));
}
const w = fs.readFileSync(new URL("../src/worker.js", import.meta.url), "utf8").match(/VER = "(.+?)"/)[1], a = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8").match(/VER = "(.+?)"/)[1];
assert.equal(w, a, "版の番号");
console.log("ok");
