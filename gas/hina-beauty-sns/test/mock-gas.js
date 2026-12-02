/* eslint-disable */
// Google Apps Script（SpreadsheetApp など）の最小モック。
// 目的：Code.gs のデータ処理（生成・重複防止・保持・採番・並べ替え）を Node 上で実行して検証すること。
// 数式の計算・見た目（色・幅など）は再現しない。範囲外アクセスや次元不一致は実物と同様にエラーにする。

'use strict';

function makeChain(target) {
  let proxy;
  proxy = new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      if (typeof prop === 'symbol') return undefined;
      return function () {
        return proxy;
      };
    },
  });
  return proxy;
}

function colToNum(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function parseA1(a1) {
  const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(a1);
  if (!m) throw new Error('mock: unsupported A1 notation ' + a1);
  const c1 = colToNum(m[1]);
  const r1 = Number(m[2]);
  const c2 = m[3] ? colToNum(m[3]) : c1;
  const r2 = m[4] ? Number(m[4]) : r1;
  return [r1, c1, r2 - r1 + 1, c2 - c1 + 1];
}

function pad(n) {
  return (n < 10 ? '0' : '') + n;
}

function displayOf(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number' && v >= 0 && v < 1) {
    const mins = Math.round(v * 1440);
    return pad(Math.floor(mins / 60)) + ':' + pad(mins % 60);
  }
  return String(v);
}

class MockRange {
  constructor(sheet, row, col, nr, nc) {
    if (row < 1 || col < 1 || nr < 1 || nc < 1) throw new Error(`mock: invalid range ${row},${col},${nr},${nc} on ${sheet.name}`);
    if (row + nr - 1 > sheet.maxRows || col + nc - 1 > sheet.maxCols) {
      throw new Error(`mock: range outside sheet ${sheet.name} (${row},${col},${nr},${nc}) max ${sheet.maxRows}x${sheet.maxCols}`);
    }
    Object.assign(this, { sheet, row, col, nr, nc });
    return makeChain(this);
  }
  _cells(fn) {
    const out = [];
    for (let r = 0; r < this.nr; r++) {
      const line = [];
      for (let c = 0; c < this.nc; c++) line.push(fn(this.sheet._get(this.row + r, this.col + c), this.row + r, this.col + c));
      out.push(line);
    }
    return out;
  }
  _checkDims(arr, what) {
    if (!Array.isArray(arr) || arr.length !== this.nr || arr.some((l) => !Array.isArray(l) || l.length !== this.nc)) {
      throw new Error(`mock: ${what} dimension mismatch on ${this.sheet.name}: expected ${this.nr}x${this.nc}, got ${arr.length}x${arr[0] && arr[0].length}`);
    }
  }
  getValues() { return this._cells((c) => (c.f ? (c.v === undefined ? '' : c.v) : c.v === undefined ? '' : c.v)); }
  getDisplayValues() { return this._cells((c) => displayOf(c.v)); }
  getFormulas() { return this._cells((c) => c.f || ''); }
  getValue() { return this.getValues()[0][0]; }
  getFormula() { return this.getFormulas()[0][0]; }
  getDisplayValue() { return this.getDisplayValues()[0][0]; }
  setValues(vals) {
    this._checkDims(vals, 'setValues');
    vals.forEach((line, r) => line.forEach((v, c) => {
      if (typeof v === 'string' && v.startsWith('=')) this.sheet._set(this.row + r, this.col + c, { f: v, v: '' });
      else this.sheet._set(this.row + r, this.col + c, { v: v, f: '' });
    }));
    return this;
  }
  setValue(v) { return this.setValues(Array.from({ length: this.nr }, () => Array(this.nc).fill(v))); }
  setFormulas(fs) {
    this._checkDims(fs, 'setFormulas');
    fs.forEach((line, r) => line.forEach((f, c) => this.sheet._set(this.row + r, this.col + c, { f: String(f), v: '' })));
    return this;
  }
  setFormula(f) { return this.setFormulas(Array.from({ length: this.nr }, () => Array(this.nc).fill(f))); }
  setNotes(n) { this._checkDims(n, 'setNotes'); return this; }
  setDataValidations(rules) {
    this._checkDims(rules, 'setDataValidations');
    rules.forEach((line, r) => line.forEach((rule, c) => this.sheet._setDv(this.row + r, this.col + c, rule)));
    return this;
  }
  setDataValidation(rule) {
    for (let r = 0; r < this.nr; r++) for (let c = 0; c < this.nc; c++) this.sheet._setDv(this.row + r, this.col + c, rule);
    return this;
  }
  getDataValidation() { return this.sheet._dv.get(this.row + ',' + this.col) || null; }
  clearDataValidations() { return this.setDataValidation(null); }
  getRow() { return this.row; }
  getColumn() { return this.col; }
  getLastRow() { return this.row + this.nr - 1; }
  getLastColumn() { return this.col + this.nc - 1; }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
  getSheet() { return this.sheet.proxy; }
  getCell(r, c) { return new MockRange(this.sheet, this.row + r - 1, this.col + c - 1, 1, 1); }
  protect() { return this.sheet._protect('RANGE'); }
  createFilter() { this.sheet.filter = { range: this }; return this.sheet.filter; }
}

class MockSheet {
  constructor(ss, name) {
    Object.assign(this, { ss, name, maxRows: 1000, maxCols: 26, cells: new Map(), _dv: new Map(), filter: null, protections: [], cf: [] });
    this.proxy = makeChain(this);
    return this.proxy;
  }
  _get(r, c) { return this.cells.get(r + ',' + c) || { v: '', f: '' }; }
  _set(r, c, cell) { this.cells.set(r + ',' + c, cell); }
  _setDv(r, c, rule) { if (rule) this._dv.set(r + ',' + c, rule); else this._dv.delete(r + ',' + c); }
  _protect(type) {
    const self = this;
    const p = makeChain({
      type, desc: '',
      setDescription(d) { this.desc = d; return p; },
      getDescription() { return this.desc; },
      setWarningOnly() { return p; },
      setUnprotectedRanges() { return p; },
      remove() { self.protections = self.protections.filter((x) => x !== p); },
    });
    this.protections.push(p);
    return p;
  }
  getName() { return this.name; }
  getParent() { return this.ss.proxy; }
  getRange(a, b, c, d) {
    if (typeof a === 'string') {
      const [r, col, nr, nc] = parseA1(a);
      return new MockRange(this, r, col, nr, nc);
    }
    return new MockRange(this, a, b, c || 1, d || 1);
  }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  getLastRow() {
    let m = 0;
    for (const [k, cell] of this.cells) if ((cell.v !== '' && cell.v !== undefined && cell.v !== null) || cell.f) m = Math.max(m, Number(k.split(',')[0]));
    return m;
  }
  getLastColumn() {
    let m = 0;
    for (const [k, cell] of this.cells) if ((cell.v !== '' && cell.v !== undefined && cell.v !== null) || cell.f) m = Math.max(m, Number(k.split(',')[1]));
    return m;
  }
  _shiftRows(fromRow, delta) {
    for (const store of [this.cells, this._dv]) {
      const next = new Map();
      for (const [k, v] of store) {
        const [r, c] = k.split(',').map(Number);
        if (delta < 0 && r >= fromRow && r < fromRow - delta) continue; // 削除される行
        const nr = r >= fromRow ? r + delta : r;
        next.set(nr + ',' + c, v);
      }
      store.clear();
      for (const [k, v] of next) store.set(k, v);
    }
  }
  insertRowsAfter(after, n) {
    if (after < 1 || after > this.maxRows) throw new Error('mock: insertRowsAfter out of range');
    this._shiftRows(after + 1, n);
    this.maxRows += n;
    return this.proxy;
  }
  deleteRows(start, n) {
    if (start < 1 || start + n - 1 > this.maxRows) throw new Error('mock: deleteRows out of range');
    this._shiftRows(start, -n);
    this.maxRows -= n;
  }
  deleteRow(r) { this.deleteRows(r, 1); }
  insertColumnsAfter(after, n) {
    if (after < 1 || after > this.maxCols) throw new Error('mock: insertColumnsAfter out of range');
    this.maxCols += n; // 末尾への追加のみ使用
    return this.proxy;
  }
  deleteColumns(start, n) {
    for (const k of [...this.cells.keys()]) if (Number(k.split(',')[1]) >= start) this.cells.delete(k);
    this.maxCols -= n;
  }
  clear() { this.cells.clear(); return this.proxy; }
  getFilter() { return this.filter; }
  getProtections(type) { return this.protections.filter((p) => p.type === type); }
  protect() { return this._protect('SHEET'); }
  setConditionalFormatRules(rules) { this.cf = rules; }
  getConditionalFormatRules() { return this.cf; }
  activate() { this.ss.active = this.proxy; return this.proxy; }
}

class MockSpreadsheet {
  constructor() {
    this.sheets = [];
    this.tz = 'America/New_York';
    this.proxy = makeChain(this);
    this.sheets.push(new MockSheet(this, 'シート1'));
    this.active = this.sheets[0];
  }
  getSheetByName(n) { return this.sheets.find((s) => s.getName() === n) || null; }
  getSheets() { return this.sheets.slice(); }
  insertSheet(name) {
    if (this.getSheetByName(name)) throw new Error('mock: duplicate sheet ' + name);
    const s = new MockSheet(this, name);
    this.sheets.push(s);
    return s;
  }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
  setActiveSheet(s) { this.active = s; return s; }
  moveActiveSheet(pos) {
    this.sheets = this.sheets.filter((x) => x !== this.active);
    this.sheets.splice(pos - 1, 0, this.active);
  }
  setSpreadsheetTimeZone(tz) { this.tz = tz; }
  getSpreadsheetTimeZone() { return this.tz; }
}

function validationBuilder() {
  const spec = {};
  let proxy;
  proxy = new Proxy({}, {
    get(_, prop) {
      if (prop === 'build') return () => Object.assign({}, spec);
      return (...args) => { spec[prop] = args; return proxy; };
    },
  });
  return proxy;
}

function createGas(options = {}) {
  const ss = new MockSpreadsheet();
  const props = new Map();
  const alerts = [];
  const promptAnswers = options.promptAnswers || [];
  const ui = {
    Button: { OK: 'OK', CANCEL: 'CANCEL', YES: 'YES', NO: 'NO' },
    ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL', YES_NO: 'YES_NO' },
    createMenu() { return makeChain({ addToUi() {} }); },
    alert(title, msg) { alerts.push({ title, msg }); return 'OK'; },
    prompt(title, msg) {
      const ans = promptAnswers.length ? promptAnswers.shift() : '';
      alerts.push({ title, msg, prompt: true });
      return { getSelectedButton: () => 'OK', getResponseText: () => ans };
    },
  };
  const SpreadsheetApp = {
    getActiveSpreadsheet: () => ss.proxy,
    getUi: () => ui,
    newDataValidation: validationBuilder,
    newConditionalFormatRule: validationBuilder,
    RecalculationInterval: { HOUR: 'HOUR' },
    WrapStrategy: { WRAP: 'WRAP', CLIP: 'CLIP' },
    BorderStyle: { SOLID: 'SOLID', SOLID_MEDIUM: 'SOLID_MEDIUM' },
    ProtectionType: { RANGE: 'RANGE', SHEET: 'SHEET' },
  };
  const Utilities = {
    formatDate(date, tz, fmt) {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
          .formatToParts(date).map((p) => [p.type, p.value])
      );
      return fmt.replace('yyyy', parts.year).replace('MM', parts.month).replace('dd', parts.day)
        .replace('HH', parts.hour).replace('mm', parts.minute).replace('ss', parts.second);
    },
  };
  const PropertiesService = {
    getDocumentProperties: () => ({
      getProperty: (k) => (props.has(k) ? props.get(k) : null),
      setProperty: (k, v) => props.set(k, String(v)),
    }),
  };
  const LockService = { getDocumentLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) };
  return { ss, props, alerts, globals: { SpreadsheetApp, Utilities, PropertiesService, LockService } };
}

module.exports = { createGas, displayOf };
