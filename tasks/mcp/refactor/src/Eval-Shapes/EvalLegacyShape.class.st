"
The shape format of the first version, read from dictionaries.
"
Class {
	#name : 'EvalLegacyShape',
	#superclass : 'Object',
	#instVars : [
		'kind'
	],
	#category : 'Eval-Shapes-Model',
	#package : 'Eval-Shapes',
	#tag : 'Model'
}

{ #category : 'initialization' }
EvalLegacyShape >> setKind: aSymbol [

	kind := aSymbol
]
