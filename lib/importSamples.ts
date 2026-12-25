// The sample sheet each import hands out — one definition, used by the screen
// that owns the import and by Settings → Data, so a sheet filled in from
// either place uploads in either place and the two can never drift apart.
//
// A sample lists EVERY column its importer reads, optional ones included, and
// fills each with an example so the format is plain (a date, a yes/no, a
// country code). Only the columns marked required have to be in a real
// upload; a column left out, or a cell left blank, means "use the default" for
// a new row and "keep what is there" for an existing one. Header labels match
// the owner's own workbooks (Billing Customers.xlsx, Articles & Stock
// V5.0.xlsx, V5.0 Reports.xlsx); lib/importAliases.ts maps them to columns.
//
// Adding a column to an importer? Add it here in the same change.

export interface SampleHeader {
  key: string;
  required?: boolean;
  // A worked-out column (Margin): the sheet fills it with a live Excel
  // formula on every row, greyed, and the importer ignores it. `col` gives
  // the column letter of another header, `r` the row number.
  formula?: (col: (key: string) => string, r: number) => string;
  // Excel number format for the column, e.g. "0%" or "@" (text, so a typed
  // date stays exactly as typed).
  numFmt?: string;
}
type Example = Record<string, string | number>;

export const CUSTOMER_SAMPLE_HEADERS: SampleHeader[] = [
  { key: "Code", required: true },
  { key: "CUSTOMER NAME", required: true },
  { key: "District" },
  { key: "Address" },
  { key: "VAT NO" },
  { key: "GROUP NAME" },
  { key: "Contact Details" },
  { key: "Overdue Threshold Days" },
  { key: "Country" },
  { key: "Salesman" },
  { key: "Active" },
];

/** `code` is the next free customer number, worked out when the file is asked for. */
export function customerSampleExample(code: string): Example {
  return {
    Code: code,
    "CUSTOMER NAME": "Example Trading LLC",
    District: "DUBAI",
    Address: "Example street, Dubai",
    "VAT NO": "100000000000000",
    "GROUP NAME": "Example Group",
    "Contact Details": "0500000000",
    "Overdue Threshold Days": 90,
    Country: "AE",
    Salesman: "Salesman's name",
    Active: "yes",
  };
}

export const PRODUCT_SAMPLE_HEADERS: SampleHeader[] = [
  { key: "ARTICLE", required: true },
  { key: "DESCRIPTION", required: true },
  { key: "PRICE" },
  { key: "Cost" },
  { key: "Stock" },
  { key: "Default Qty" },
  { key: "Rack" },
  { key: "BARCODE" },
  { key: "Category" },
  { key: "Brand" },
  { key: "Active" },
  // The product form's manager fields (VAC, GRN date, stock holding days) —
  // blank keeps working them out from purchases. With "add to stock", the GRN
  // date is that of the stock being added. The older headings "VAC China" and
  // "Stock Arrival Date" are still read.
  { key: "VAC" },
  { key: "GRN Date", numFmt: "@" },
  { key: "Stock Holding Days" },
  // The Extra section. CBM and weight are of one carton.
  { key: "Supplier" },
  { key: "COO" },
  { key: "RMB Cost" },
  { key: "Ctn Qty" },
  { key: "CBM" },
  { key: "Weight (kg)" },
  { key: "HS Code", numFmt: "@" },
  // Other SKUs this one sells from one stock with, comma-separated, and for a
  // combo the products it is made of ("2x" for two of one in each set). The
  // import ADDS these links; it never takes one away.
  { key: "Shared Stock" },
  { key: "Combo Of" },
  // (PRICE − Cost) ÷ PRICE, as the product form shows it. Read-only.
  {
    key: "Margin",
    numFmt: "0%",
    formula: (c, r) => `IF(AND(ISNUMBER(${c("PRICE")}${r}),${c("PRICE")}${r}>0,ISNUMBER(${c("Cost")}${r})),(${c("PRICE")}${r}-${c("Cost")}${r})/${c("PRICE")}${r},"")`,
  },
];

export const PRODUCT_SAMPLE_EXAMPLE: Example = {
  ARTICLE: "TTS100",
  DESCRIPTION: "Example product",
  PRICE: 25,
  Cost: 15,
  Stock: 100,
  "Default Qty": 12,
  Rack: "A1",
  BARCODE: "6290000000000",
  Category: "Example category",
  Brand: "Example brand",
  Active: "yes",
  VAC: 14.5,
  "GRN Date": "2026-11-15",
  "Stock Holding Days": 45,
  Supplier: "Example supplier",
  COO: "China",
  "RMB Cost": 60,
  "Ctn Qty": 24,
  CBM: 0.08,
  "Weight (kg)": 12.5,
  "HS Code": "39241000",
  "Shared Stock": "TTS100B",
  "Combo Of": "",
};

export const ORDER_SAMPLE_HEADERS: SampleHeader[] = [
  { key: "Invoice" },
  { key: "Customer", required: true },
  { key: "Article", required: true },
  { key: "Quantity", required: true },
  { key: "Price" },
  { key: "Salesman" },
  { key: "PO Number" },
  { key: "Note" },
];

// Price is filled here to show the format; in a real sheet leave it blank to
// charge what this customer last paid (or the list price), because a price
// written on the sheet overrides both.
export const ORDER_SAMPLE_EXAMPLE: Example = {
  Invoice: "A-1",
  Customer: "20001",
  Article: "TTS100",
  Quantity: 12,
  Price: 25,
  Salesman: "Salesman's name",
  "PO Number": "PO-1001",
  Note: "Deliver before noon",
};

// E-commerce: a day's products, a few orders at a time. The example articles
// are ones no product is called: a sample uploaded with them left in is
// refused instead of taking real stock.
export const ECOMMERCE_DAILY_HEADERS: SampleHeader[] = [
  { key: "Date", numFmt: "@" },
  { key: "Article", required: true },
  { key: "Quantity", required: true },
  { key: "Received Total" },
  { key: "Note" },
];

export function ecommerceDailyExamples(today: string): Example[] {
  return [
    { Date: today, Article: "EXAMPLE-1", Quantity: 2, "Received Total": "", Note: "" },
    { Date: today, Article: "EXAMPLE-2", Quantity: 1, "Received Total": 45.5, Note: "Amount known already" },
  ];
}

// E-commerce: many orders at once. An order with several articles takes one
// row for each, all with its order number. Text, so Excel keeps every digit.
export const ECOMMERCE_ORDERS_HEADERS: SampleHeader[] = [
  { key: "Order No", required: true, numFmt: "@" },
  { key: "Date", numFmt: "@" },
  { key: "Article", required: true },
  { key: "Quantity", required: true },
  { key: "Received Total" },
  { key: "Note" },
];

export function ecommerceOrdersExamples(today: string): Example[] {
  return [
    { "Order No": "407-1234567-1234567", Date: today, Article: "EXAMPLE-1", Quantity: 1, "Received Total": "", Note: "" },
    { "Order No": "407-1234567-1234567", Date: today, Article: "EXAMPLE-2", Quantity: 2, "Received Total": "", Note: "" },
    { "Order No": "407-7654321-7654321", Date: today, Article: "EXAMPLE-1", Quantity: 3, "Received Total": 119, Note: "" },
  ];
}

export const EXPENSE_SAMPLE_HEADERS: SampleHeader[] = [
  { key: "TYPE", required: true },
  { key: "Category", required: true },
  { key: "AMOUNT", required: true },
  { key: "DATE", required: true },
  { key: "DESCRIPTION" },
  { key: "NOTES" },
  { key: "SALESMAN" },
];

export function expenseSampleExample(): Example {
  return {
    TYPE: "fixed",
    Category: "Rent",
    AMOUNT: 5000,
    DATE: new Date().toISOString().slice(0, 10),
    DESCRIPTION: "Warehouse rent",
    NOTES: "September",
    SALESMAN: "Salesman's name",
  };
}
