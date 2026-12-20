"A reference solution: the grader must pass on it. The last Adèle's marker is read with the space that ends her line of data, and the group lists print only a marker that is exactly + or -. Read it trimmed."
(AMStudent class >> #readFromDataString:) in: [ :method |
	AMStudent class
		compile: (method sourceCode copyReplaceAll: 'readStream upToEnd' with: 'readStream upToEnd trimBoth')
		classified: method protocol ].
'solved'
