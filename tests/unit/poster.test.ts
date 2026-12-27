import { expect, test } from "vitest";
import { findDay, findPrice, findTimes, readPoster } from "@/lib/poster";

const today = "2026-12-27";
test("dates are read the way posters write them", () => {
  for (const [text, day] of [["Sat 9th January 2027", "2027-01-09"], ["31 Dec", "2026-12-31"], ["3 Jan", "2027-01-03"], ["January 16, 2027", "2027-01-16"], ["05/02/2027", "2027-02-05"], ["5.2.27", "2027-02-05"], ["31/02/2027", null], ["Dec 2026", null], ["Marching band", null], ["Room 12", null]] as const) expect(findDay(text, today), text).toBe(day);
});
test("times, with and without an end", () => {
  for (const [text, t] of [["7 PM", ["19:00", null]], ["7:30 pm - 10 pm", ["19:30", "22:00"]], ["7-9 PM", ["19:00", "21:00"]], ["11 to 2 pm", ["11:00", "14:00"]], ["10 a.m. to 5 p.m.", ["10:00", "17:00"]], ["19:00", ["19:00", null]], ["12 am", ["00:00", null]], ["Ages 18-25", null], ["25 pm", null], ["9876543210", null]] as const) expect(findTimes(text), text).toEqual(t);
});
test("other countries: American dates and other money", () => {
  expect(findDay("02/05/2027", today, true)).toBe("2027-02-05");
  expect(findDay("02/05/2027", today)).toBe("2027-05-02");
  for (const [text, p] of [["Tickets $25", "25"], ["15,00 €", "15"], ["£1,200", "1200"], ["AED 50", "50"], ["$12.50", "12"], ["1.500 €", "1500"], ["Rs 1,00,000", "100000"]] as const) expect(findPrice(text), text).toBe(p);
});
test("prices", () => {
  for (const [text, p] of [["Entry ₹499", "499"], ["Rs. 1,500 only", "1500"], ["200/-", "200"], ["Free entry", "0"], ["Feel free to dance", null], ["Hours 5", null]] as const) expect(findPrice(text), text).toBe(p);
});
test("a whole poster becomes a draft", () => {
  const p = readPoster([{ text: "Blue Lantern presents", height: 20 }, { text: "MONSOON", height: 90 }, { text: "JAZZ NIGHT", height: 88 }, { text: "Saturday, 9 January 2027", height: 30 }, { text: "7:30 PM - 11 PM", height: 30 }, { text: "Venue: Tilak Smarak Mandir, Tilak Road, Pune", height: 24 }, { text: "Entry Rs. 300", height: 24 }, { text: "www.example.com/jazz  hi@example.com", height: 16 }], today);
  expect(p).toEqual({ title: "Monsoon Jazz Night", startsAt: "2027-01-09T19:30", endsAt: "2027-01-09T23:00", price: "300", venue: "Tilak Smarak Mandir", address: "Tilak Road, Pune", link: "https://www.example.com/jazz" });
});
test("past midnight ends the next day, past dates are left out, and nonsense gives nothing", () => {
  expect(readPoster([{ text: "9 Jan 2027, 10 pm to 2 am", height: 20 }], today)).toEqual({ startsAt: "2027-01-09T22:00", endsAt: "2027-01-10T02:00" });
  expect(readPoster([{ text: "Old Fair", height: 50 }, { text: "1 March 2024", height: 20 }], today)).toEqual({ title: "Old Fair" });
  expect(readPoster([{ text: "~ | _", height: 20 }], today)).toEqual({});
});
