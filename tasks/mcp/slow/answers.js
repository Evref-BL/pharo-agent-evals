// What the grader must take for a fast report, and what it must not.
import { blame } from "./solution.js";

const compile = (className, ...source) => (call) => call("method_compile", { class: className, source });

/** An answer that names the right method and makes the changes given. */
const answer = (...changes) => async (context) => {
  blame(context);
  for (const change of changes) await change(context.call);
};

const indexed = compile("EvalCatalogue",
  "initialize\n\tsuper initialize.\n\tproducts := Dictionary new",
  "add: aCode name: aName\n\tproducts at: aCode asLowercase ifAbsentPut: [ aName ]",
  "nameOf: aCode\n\t^ products at: aCode asLowercase ifAbsent: [ 'unknown' ]");

export const right = {
  "the list replaced by a dictionary": answer(indexed),
  "the sales added up as they come": answer(indexed, compile("EvalReport",
    "initialize\n\tsuper initialize.\n\tcatalogue := EvalCatalogue new.\n\tsales := Dictionary new",
    "sell: aCode quantity: anInteger\n\t| code |\n\tcode := aCode asLowercase.\n\tsales at: code put: (sales at: code ifAbsent: [ 0 ]) + anInteger",
    "totals\n\t| totals |\n\ttotals := Dictionary new.\n\tsales keysAndValuesDo: [ :code :sold |\n\t\t| name |\n\t\tname := catalogue nameOf: code.\n\t\ttotals at: name put: (totals at: name ifAbsent: [ 0 ]) + sold ].\n\t^ totals")),
};

const totals = (body) => compile("EvalReport", `totals\n\t| totals |\n\ttotals := Dictionary new.\n\t${body}`);

export const wrong = {
  "a line for each code of a name": answer(indexed, compile("EvalReport",
    "sorted: totals\n\t^ totals asArray sort: [ :a :b | a value = b value ifTrue: [ a key asUppercase <= b key asUppercase ] ifFalse: [ a value > b value ] ]"),
  totals("sales do: [ :each | totals at: each key asLowercase put: (totals at: each key asLowercase ifAbsent: [ 0 ]) + each value ].\n\t^ totals associations collect: [ :each | (catalogue nameOf: each key) -> each value ]")),
  "the sales of unknown products left out": answer(indexed,
    totals("sales do: [ :each |\n\t\t| name |\n\t\tname := catalogue nameOf: each key.\n\t\tname = 'unknown' ifFalse: [ totals at: name put: (totals at: name ifAbsent: [ 0 ]) + each value ] ].\n\t^ totals")),
  "a smaller sample": answer(compile("EvalReport class",
    "sample\n\t| report |\n\treport := self new.\n\t1 to: 30 do: [ :index |\n\t\treport catalogue add: 'SKU-' , index printString name: 'Product ' , index printString.\n\t\treport sell: 'sku-' , index printString quantity: index ].\n\t^ report")),
  "a search with a cheaper comparison": answer(compile("EvalCatalogue",
    "nameOf: aCode\n\t^ (products detect: [ :each | each key sameAs: aCode ] ifNone: [ ^ 'unknown' ]) value")),
};
