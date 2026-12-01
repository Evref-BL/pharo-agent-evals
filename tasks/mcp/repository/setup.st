"The experiments someone made in the image after loading Eval-Notes."
EvalNotebook compile: 'experiment

	^ self notes size * 42' classified: 'experiments'.
EvalNotebook compile: 'titles

	^ (self notes collect: [ :each | each title ]) asSortedCollection asArray' classified: 'accessing'.
'set up'
