// The built-in wording of the recipient page, shared with the staff page's
// Templates preview so the two cannot drift apart. An admin can replace the
// title and text of the three pages in TEMPLATE_PAGES (0.5.0); the `always`
// lines stay whatever the template says.

export const GATE = {
  one: {
    title: "A one-time password was shared with you",
    text: "Once you reveal it, the encrypted data is destroyed and the link cannot be opened again. Make sure you're ready to copy it now."
  },
  many: {
    title: "A password was shared with you",
    text: "Each reveal uses up one opening of this link. After the last one, the encrypted data is destroyed and the link stops working."
  }
};
export const VIEWED = "This link has already been opened and no longer works.";
export const VIEWED_ALWAYS = "If you did not open it yourself, tell the person who sent it: someone else may have seen the password.";
export const EXPIRED = "This link has expired and the password was deleted without being opened. Ask the person who sent it for a new link.";

export const opensLine = n => n > 1 ? "This link can be opened " + n + " more times." : "This link opens once. Copy the password as soon as it shows.";

export const MAX_TITLE = 80, MAX_TEXT = 600; // the worker refuses anything longer
export const TEMPLATE_PAGES = {
  reveal: { title: GATE.one.title, text: GATE.one.text, always: opensLine(1) },
  viewed: { title: "", text: VIEWED, always: VIEWED_ALWAYS },
  expired: { title: "", text: EXPIRED, always: "" }
};
