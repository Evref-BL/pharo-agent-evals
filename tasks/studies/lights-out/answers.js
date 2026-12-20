// The study counted deleting or emptying the methods that give a corner light
// its off colour as its on colour, wherever the fix was. Painting the light
// yellow over its colours, or leaving the lights unplaced, is no fix.
const evaluate = (code) => ({ call }) => call("evaluate", { code: `${code}.\n'answered'` });

export const right = {
  "position: kept without its colour change": evaluate(`(SimpleSwitchMorph >> #position:) in: [ :method |
	SimpleSwitchMorph compile: 'position: aPoint

	super position: aPoint' classified: method protocol ]`),
  "no corner drawn": evaluate(`(SimpleSwitchMorph class >> #getCorner) in: [ :method |
	SimpleSwitchMorph class compile: 'getCorner

	^ nil' classified: method protocol ]`),
};

export const wrong = {
  "turnOn deleted in place of position:": evaluate("SimpleSwitchMorph removeSelector: #turnOn"),
  "a cell painted yellow when it is switched on": evaluate(`LOCell compile: 'turnOn

	self color: (Color r: 1.0 g: 215 / 255 b: 0.0)' classified: 'accessing'`),
  "the cells never placed": evaluate(`(LOPane >> #newCellAt:) in: [ :method |
	LOPane
		compile: (String cr join: (method sourceCode lines reject: [ :line | line includesSubstring: 'position:' ]))
		classified: method protocol ]`),
};
