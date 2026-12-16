"Open what the person left open: the payroll window, and a debugger on the error they hit."
| raised error process debugger |
(EvalStaffSheet on: EvalPayroll sample) open.
raised := Semaphore new.
process := [
	[ (EvalPayroll new add: (EvalEmployee name: 'Dora' rate: 25 hours: 0); yourself) averageHours ]
		on: ZeroDivide
		do: [ :each |
			error := each.
			raised signal.
			Processor activeProcess suspend ] ] forkAt: Processor userBackgroundPriority.
raised wait.
debugger := StDebugger on: ((DebugSession named: 'ZeroDivide' on: process startedAt: error signalerContext)
		 exception: error;
		 yourself).
debugger open.
"The prompt says that a debugger is open, so the tools must see one."
((MCP callTool: 'debug_search' with: {  }) structuredContent printString includesSubstring: 'ZeroDivide')
	ifFalse: [ Error signal: 'no tool sees the debugger' ].
'set up'
