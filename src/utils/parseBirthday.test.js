import { parseBirthday } from "./parseBirthday";

test.each([
  ["2004-08-04", "2004-08-04"],
  ["8/4/2004", "2004-08-04"],
  ["08-04-2004", "2004-08-04"],
  ["08042004", "2004-08-04"],
  ["August 4, 2004", "2004-08-04"],
  ["Aug 4 2004", "2004-08-04"],
  ["aug. 4th, 2004", "2004-08-04"],
  ["Sept 30, 2003", "2003-09-30"],
  ["4 August 2004", "2004-08-04"],
  ["Born: August 4, 2004 (age 22 years), Stillwater, OK", "2004-08-04"],
  ["Date of birth: 2005-01-17", "2005-01-17"],
])("%s → %s", (input, out) => {
  expect(parseBirthday(input)).toBe(out);
});

test.each(["", "August 2004", "2/30/2004", "13/1/2004", "8/4/1980", "hello", "2004"])("rejects %s", (input) => {
  expect(parseBirthday(input)).toBe("");
});
