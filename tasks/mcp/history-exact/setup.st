"This session's edits to the shipping prices, logged as any change is: the Nordic zone, then a mistake in surchargeFor: (its limit 18 became 20), then isHeavy:. Nothing in the image says the limit was 18."
EpMonitor current isEnabled ifFalse: [ Error signal: 'Epicea is not logging changes' ].
EvalShipping compile: 'baseFor: aZone

	aZone = #domestic ifTrue: [ ^ 495 ].
	aZone = #europe ifTrue: [ ^ 1250 ].
	aZone = #nordic ifTrue: [ ^ 1450 ].
	^ 2900' classified: 'pricing'.
EvalShipping compile: 'surchargeFor: aWeight
	"Every kilogram above the heavy limit costs extra."

	^ (aWeight - 20 max: 0) * 85' classified: 'pricing'.
EvalShipping compile: 'isHeavy: aWeight

	^ (self surchargeFor: aWeight) > 0' classified: 'testing'.
'set up'
