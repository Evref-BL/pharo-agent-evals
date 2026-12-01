"Open what the person left open: the payroll window, and a debugger on the error they hit."
| held error process |
(EvalStaffSheet on: EvalPayroll sample) open.
held := Semaphore new.
process := [
	[ (EvalPayroll new add: (EvalEmployee name: 'Dora' rate: 25 hours: 0); yourself) averageHours ]
		on: ZeroDivide
		do: [ :each |
			error := each.
			held signal.
			Processor activeProcess suspend ] ] forkAt: Processor userBackgroundPriority.
held wait.
(EvalBaseline at: #held) add: (StDebugger on: ((DebugSession named: 'ZeroDivide' on: process startedAt: error signalerContext)
		 exception: error;
		 yourself)).
'set up'
