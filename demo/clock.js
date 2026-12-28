// The demo always opens at 3:20 PM, so there is a full day to look at. The clock then runs normally.
const Real = window.Date;
const open = new Real();
const shift = new Real(open.getFullYear(), open.getMonth(), open.getDate(), 15, 20).getTime() - open.getTime();
window.Date = class extends Real {
  constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
  static now() { return Real.now() + shift; }
};
