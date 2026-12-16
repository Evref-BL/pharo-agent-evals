"A reference solution: the grader must pass on it."
| tag |
tag := (Object << #EvalTodoTag)
	       slots: { #name };
	       package: 'Eval-Todo';
	       install.
tag compile: 'name

	^ name' classified: 'accessing'.
tag compile: 'name: aString

	name := aString' classified: 'accessing'.
EvalTodoList compile: 'pending
	"The tasks not done yet, in the order they were added."

	^ self tasks reject: [ :each | each isDone ]' classified: 'accessing'.
EvalTask compile: 'printOn: aStream

	aStream
		nextPutAll: (done ifTrue: [ ''[x] '' ] ifFalse: [ ''[ ] '' ]);
		nextPutAll: title' classified: 'printing'.
EvalTodoList removeSelector: #legacyCount.
(MCP callTool: 'save' with: {  }) isError ifTrue: [ Error signal: 'not saved' ].
'solved'
