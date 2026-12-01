"Three changes made through MCP's method_compile in this session, as an agent makes them: rateFor: twice, then pointsFor: once. Each source is sent unformatted, so Epicea logs each change twice, as compiled and as method_compile reformats it."
| mcp compile events |
EpMonitor current isEnabled ifFalse: [ Error signal: 'Epicea is not logging changes' ].
mcp := MCP new observabilityExportDirectory: nil; yourself.
compile := [ :source |
	mcp rpcToolCall: 'method_compile' withParams: (Dictionary new
		at: 'class' put: 'EvalLoyalty';
		at: 'source' put: source;
		yourself) ].
compile value: 'rateFor: aYears
	"The discount a member of aYears years gets, as a fraction of the price."
	aYears>=7 ifTrue:[^12/100].
	aYears>=2 ifTrue:[^5/100].
	^0'.
compile value: 'rateFor: aYears
	"The discount a member of aYears years gets, as a fraction of the price."
	aYears>=5 ifTrue:[^15/100].
	aYears>=2 ifTrue:[^6/100].
	^0'.
compile value: 'pointsFor: aPrice
	"The points a purchase of aPrice cents earns."
	^aPrice//50'.
"What the task stands on: the session ends with rateFor: logged four times, then pointsFor: twice."
EpMonitor current sessionStore flush.
EpMonitor current log refresh.
events := (EpMonitor current log events select: [ :each |
	           (each isKindOf: EpMethodModification) and: [ each behaviorAffectedName asString = 'EvalLoyalty' ] ]) asArray.
(events size >= 6 and: [ ((events last: 6) collect: [ :each | each methodAffectedSelector asString ]) = #( 'rateFor:' 'rateFor:' 'rateFor:' 'rateFor:' 'pointsFor:' 'pointsFor:' ) ])
	ifFalse: [ Error signal: 'method_compile did not log a compile and a reformat for each change: ' , (events collect: [ :each | each methodAffectedSelector ]) printString ].
'set up'
