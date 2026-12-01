"An earlier session of this image: taxLines removed as dead code, logged as any change is, then the image saved. task.json's restart then stops the image and starts it again, so the removal is in an older file of the image's own history directory, and the session the agent works in holds none of it."
EpMonitor current isEnabled ifFalse: [ Error signal: 'Epicea is not logging changes' ].
EvalInvoice removeSelector: #taxLines.
"An image started from this save resumes the process that saved it, which then has nothing left to do."
Smalltalk saveSession isImageStarting ifTrue: [ ^ 'started from the save' ].
'set up'
