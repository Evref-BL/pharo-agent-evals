"A reference solution: the grader must pass on it. Only the three methods the rewrite changed go back."
EvalTicket compile: 'errorFor: aCode

	^ ''Unknown seat code '' , aCode printString' classified: 'printing'.
EvalBadge compile: 'debugDescription

	^ ''EvalBadge('' , name printString , '')''' classified: 'printing'.
EvalReceipt compile: 'auditLine

	^ ''receipt '' , code printString , '' amount '' , amount printString' classified: 'printing'.
'solved'
