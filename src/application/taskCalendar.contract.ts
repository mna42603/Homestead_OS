import { assertAdapterCompatibility, type ApplicationResult, type Page } from './contracts';
import { COMPLETE_TASK_COMMAND, LIST_TASKS_QUERY, createTaskCalendarApplication, type CompleteTaskCommand, type ListTasksQuery, type TaskCalendarWorkflowPort, type TaskCompletionView, type TaskView } from './taskCalendar';
import { allowAllApplicationPolicies } from './policies';

export type TaskCalendarContractFixture = { port: TaskCalendarWorkflowPort; command: CompleteTaskCommand; query: ListTasksQuery };
export type TaskCalendarContractObservation = { before: ApplicationResult<Page<TaskView>>; completed: ApplicationResult<TaskCompletionView>; replay: ApplicationResult<TaskCompletionView>; after: ApplicationResult<Page<TaskView>> };

export function exerciseTaskCalendarContract(fixture: TaskCalendarContractFixture): TaskCalendarContractObservation {
  assertAdapterCompatibility(fixture.port.compatibility, [COMPLETE_TASK_COMMAND], [LIST_TASKS_QUERY]);
  const application = createTaskCalendarApplication(fixture.port, allowAllApplicationPolicies());
  const before = application.query(fixture.query);
  const completed = application.execute(fixture.command);
  const replay = application.execute(fixture.command);
  const after = application.query({ ...fixture.query, filter: { status: 'completed' } });
  return { before, completed, replay, after };
}
