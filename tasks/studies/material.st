"The image the participants of the object-centric breakpoints study debugged in (Pharo-XP-Tools/XPImageGeneration, branch exp-ocd), on Pharo 10: Ammolite Magenta, Lights Out and the study's tasks, at the commits they loaded, with both bugs in place. As in the participants' image, the image's history records none of it.
The study's installer, OCDTaskInstaller, would give the Lights Out bug away: its statements are run from its source in the checkout, and the class itself is never loaded. The checkout is then deleted.
Pharo 10 needs three changes to behave as the participants' Pharo 9 did."
| checkouts load tasks installer |
checkouts := '{{checkouts}}' asFileReference.
load := [ :baseline :directory |
	Metacello new
		baseline: baseline;
		repository: 'tonel://' , directory fullName;
		onWarningLog;
		load ].
tasks := checkouts / 'OCDEvalTasks'.
EpMonitor current disableDuring: [
	"Pharo 10 deprecates methods that Ammolite calls, and Pharo 9 did not. Its warnings would open debuggers in the application's window. This holds for the agent's code too."
	Deprecation
		activateTransformations: false;
		raiseWarning: false;
		showWarning: false.
	load value: 'AmmoliteMagenta' value: checkouts / 'AmmoliteMagenta'.
	load value: 'LightsOutGame' value: checkouts / 'LightsOutGame' / 'src'.
	#( 'OCD-Tasks' 'OCD-Tasks-Tutorial' ) do: [ :name |
		| definitions |
		self packageOrganizer ensurePackage: name.
		definitions := (TonelReader on: tasks fileName: name) snapshot definitions.
		installer := definitions
			detect: [ :each | each isMethodDefinition and: [ each className = #OCDTaskInstaller and: [ each selector = #installTasks ] ] ]
			ifNone: [ installer ].
		(MCSnapshot fromDefinitions: (definitions reject: [ :each | (each respondsTo: #className) and: [ each className = #OCDTaskInstaller ] ])) install ].
	Smalltalk compiler evaluate: (String cr join: installer source lines allButFirst).
	"Pharo 10's Spec keeps an application's stylesheet in its configuration: Ammolite's window would not open."
	(AMGroupBuilderPresenter >> #updateOutputFontSize) in: [ :method |
		AMGroupBuilderPresenter
			compile: (method sourceCode copyReplaceAll: '(self application propertyAt: ''styleSheet'')' with: 'self application styleSheet')
			classified: method protocol ].
	"Pharo 10's inspector enables its object-centric breakpoint commands only while a slot is selected, which leaves out halting on a call to a method. Pharo 9's, which the participants had, enabled them always."
	Smalltalk at: #StBreakpointCommand ifPresent: [ :command |
		(command includesSelector: #canBeExecuted) ifTrue: [ command removeSelector: #canBeExecuted ] ] ].
tasks ensureDeleteAll.
'set up'
