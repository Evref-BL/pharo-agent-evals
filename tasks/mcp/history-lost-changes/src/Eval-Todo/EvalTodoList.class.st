"
A to-do list: tasks, in the order they were added.
"
Class {
	#name : 'EvalTodoList',
	#superclass : 'Object',
	#instVars : [
		'tasks'
	],
	#category : 'Eval-Todo',
	#package : 'Eval-Todo'
}

{ #category : 'adding' }
EvalTodoList >> add: aTitle [
	"Add a task of that title, and answer it."

	^ self tasks add: (EvalTask title: aTitle)
]

{ #category : 'accessing' }
EvalTodoList >> doneCount [

	^ (self tasks select: [ :each | each isDone ]) size
]

{ #category : 'accessing' }
EvalTodoList >> legacyCount [
	"How many tasks, done or not: what the first version of the list showed."

	^ self tasks size
]

{ #category : 'accessing' }
EvalTodoList >> tasks [

	^ tasks ifNil: [ tasks := OrderedCollection new ]
]
