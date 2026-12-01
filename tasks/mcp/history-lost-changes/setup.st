"The image saved with Eval-Todo as loaded, then a stretch of work, logged as any change is and never saved: a new class, a new method, a changed one and a removed one. task.json's restart stops the image without saving it and starts it again, so the work is only in the history of the session it was made in."
| tag |
EpMonitor current isEnabled ifFalse: [ Error signal: 'Epicea is not logging changes' ].
"An image started from this save resumes the process that saved it: there, the work below was never done."
Smalltalk saveSession isImageStarting ifTrue: [ ^ 'started from the save' ].
tag :=(Object << #EvalTodoTag)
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
"Written to disk now, as Epicea would have a moment later: the stop must lose the image's memory, not the history."
EpMonitor current sessionStore flush.
'set up'
