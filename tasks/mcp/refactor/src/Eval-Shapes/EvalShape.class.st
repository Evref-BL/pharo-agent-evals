"
A plane figure that knows its area.
"
Class {
	#name : 'EvalShape',
	#superclass : 'Object',
	#category : 'Eval-Shapes-Model',
	#package : 'Eval-Shapes',
	#tag : 'Model'
}

{ #category : 'instance creation' }
EvalShape class >> legacyFrom: aDictionary [

	^ EvalLegacyShape new
		  setKind: (aDictionary at: #kind);
		  yourself
]

{ #category : 'computing' }
EvalShape >> calcArea [

	^ self subclassResponsibility
]

{ #category : 'printing' }
EvalShape >> summary [

	^ self describe , ' of area ' , self calcArea printString
]
