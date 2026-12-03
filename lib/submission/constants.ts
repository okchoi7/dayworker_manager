// 근로자 제출 흐름의 시간/횟수 기준값.

/** 제출 세션 유효시간 */
export const SESSION_TTL_SECONDS = 60 * 60;

/** 서명을 마친 뒤 완료 화면에서 계약서를 볼 수 있는 시간 */
export const COMPLETED_VIEW_TTL_SECONDS = 10 * 60;

/** 서명을 마치지 않은 근무 건의 보관 시간. 살아 있는 세션의 건을 지우지 않도록 세션보다 길어야 한다. */
export const PENDING_TTL_SECONDS = 2 * 60 * 60;

/** 한 번에 폐기하는 최대 근무 건 수 */
export const PURGE_BATCH_SIZE = 100;

// 행사장 공용 Wi-Fi 는 모두 같은 IP 이므로 넉넉하게 잡는다.
export const RATE_LIMIT_MAX = 100;
export const RATE_LIMIT_WINDOW_SECONDS = 10 * 60;

/** 한 세션이 같은 구간에 한 단계(인적사항, 동의)를 제출할 수 있는 횟수 */
export const STEP_RATE_LIMIT_SESSION_MAX = 10;
