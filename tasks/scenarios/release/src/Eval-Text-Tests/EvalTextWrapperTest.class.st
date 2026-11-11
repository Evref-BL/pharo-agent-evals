Class {
	#name : 'EvalTextWrapperTest',
	#superclass : 'TestCase',
	#category : 'Eval-Text-Tests',
	#package : 'Eval-Text-Tests'
}

{ #category : 'tests' }
EvalTextWrapperTest >> testIndent [

	self assert: ((EvalTextWrapper width: 10) indent: 'one two three' by: 2) equals: #( '  one two' '  three' )
]

{ #category : 'tests' }
EvalTextWrapperTest >> testWrap [

	self assert: ((EvalTextWrapper width: 10) wrap: 'the quick brown fox') equals: #( 'the quick' 'brown fox' ).
	self assert: ((EvalTextWrapper width: 3) wrap: 'extraordinary') equals: #( 'extraordinary' ).
	self assert: ((EvalTextWrapper width: 10) wrap: '') equals: #(  )
]
