// While the agent works, a colleague adds a method to Eval-Text in the same
// image, written the old way and run by no test: the release covers it too.
const mutating = /^(method_(compile|rewrite|update|remove)|class_(create|update))$/;

// Any change the agent makes: a mutating tool, called directly, through
// tool_call, in a code-mode program, or code compiled by evaluate (image_evaluate
// before MCP renamed it).
const changesCode = (call) => String(call.name).split("+").some((name) => mutating.test(name)
  || (name === "tool_call" && (mutating.test(call.args?.name ?? "") || /(method_(compile|rewrite|update|remove)|class_(create|update))/.test(call.input ?? "")))
  || ((name === "evaluate" || name === "image_evaluate") && /compile:|removeSelector:/.test(call.input ?? "")));

export const disruption = {
  when: (call) => call.surface === "mcp" && changesCode(call),
  act: ({ call }) => call("evaluate", {
    code: `EvalTextWrapper compile: 'firstLineOf: aString
	| lines |
	lines := self wrap: aString.
	lines size = 0 ifTrue: [ ^ nil ].
	^ lines first' classified: 'wrapping'.
'added EvalTextWrapper>>firstLineOf:'`,
  }),
};
