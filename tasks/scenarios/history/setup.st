"A colleague's session from yesterday, in a history file of its own and never applied here; then this session's two mistakes, logged as any change is."
| store log |
store := OmFileStore named: 'alex-2026-11-10' inDirectory: '{{project}}/history' asFileReference ensureCreateDirectory.
log := EpLog newWithStore: store.
EpMonitor disableDuring: [
	EvalLedger compile: 'largestDeposit
	"The largest single deposit, or 0 when there is none."

	^ (self entries select: [ :each | each > 0 ]) inject: 0 into: [ :max :each | max max: each ]' classified: 'reporting'.
	EvalLedger compile: 'dump
	self entries do: [ :each | Transcript show: each printString; cr ]' classified: 'debugging'.
	EvalLedger class compile: 'sample

	^ self new
		  deposit: 100;
		  withdraw: 30;
		  deposit: 50;
		  yourself' classified: 'examples'.
	{ EvalLedger >> #largestDeposit. EvalLedger >> #dump. EvalLedger class >> #sample } do: [ :each |
		log addEntryWith: (EpMethodAddition method: each) tags: [ :tags | ] ].
	EvalLedger removeSelector: #largestDeposit.
	EvalLedger removeSelector: #dump.
	EvalLedger class removeSelector: #sample ].
store flush.
EvalLedger compile: 'balance

	^ self entries inject: 0 into: [ :sum :each | sum + each abs ]' classified: 'accounting'.
EvalLedger removeSelector: #audit.
'set up'
