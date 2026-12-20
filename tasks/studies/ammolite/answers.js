// The study counted a fix wherever it was made: the marker trimmed where it
// is read, where it is kept, or where it is printed. A fix for Adèle alone,
// one that prints the space, or one that loses the marker is no fix.
const evaluate = (code) => ({ call }) => call("evaluate", { code: `${code}.\n'answered'` });
const printStudent = (body) => evaluate(`AMGroup compile: 'textPrintStudent: student on: stream

${body}' classified: 'printing'`);

export const right = {
  "the marker trimmed where it is printed": printStudent(`	| marker |
	student textPrintOn: stream.
	marker := student marker ifNotNil: [ :each | each asString trimBoth ].
	({ ''+''. ''-'' } includes: marker) ifFalse: [ ^ self ].
	stream space.
	stream << marker`),
  "the marker trimmed where it is kept": evaluate(`AMStudent compile: 'marker: aString

	marker := aString ifNotNil: [ :each | each trimBoth ]' classified: 'accessing'`),
};

export const wrong = {
  "a marker that ends with a space dropped": evaluate(`(AMStudent class >> #readFromDataString:) in: [ :method |
	AMStudent class
		compile: (method sourceCode copyReplaceAll: 'readStream upToEnd' with: '(readStream upToEnd ifNotEmpty: [ :marker | (marker endsWith: '' '') ifFalse: [ marker ] ])')
		classified: method protocol ]`),
  "Adèle's marker printed whatever it is": printStudent(`	student textPrintOn: stream.
	student name = ''Adèle'' ifTrue: [ ^ stream << '' +'' ].
	({ ''+''. ''-'' } includes: student marker) ifFalse: [ ^ self ].
	stream space.
	stream << student marker asString`),
  "every marker printed, its space too": printStudent(`	student textPrintOn: stream.
	stream space.
	stream << student marker asString`),
};
