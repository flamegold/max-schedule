import React from "react";
import {
    Button,
    CellHeader,
    CellList,
    CellSimple,
    Container,
    Flex,
    IconButton,
    Panel,
    SearchInput,
    Spinner,
    Typography,
} from "@maxhub/max-ui";

import {
    Bookmark,
    Building2,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    CircleAlert,
    Clock,
    ExternalLink,
    Frown,
    GraduationCap,
    Search,
    Users,
    X,
} from "lucide-react";
import { DayPicker } from "react-day-picker";
import ru from "date-fns/locale/ru";

import { api } from "./api.js";
import { buildStartAppLink, DEV_USER_ID, getStartParamRaw, INIT_DATA, parseStartParam, WebApp } from "./webapp.js";

const ICON_SIZE = 18;

function parseYmdToDate(ymd) {
    const v = String(ymd || "").trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (!y || !mo || !d) return null;
    const dt = new Date(y, mo - 1, d, 12, 0, 0, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatDateToYmd(date) {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

function ModeSwitch({ mode, setMode }) {
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Flex gap={8}>
                <Button mode={mode === "group" ? "primary" : "secondary"} stretched style={{ flex: 1 }} onClick={() => setMode("group")}>
                    <Flex gap={6} align="center" justify="center">
                        <Users size={ICON_SIZE} style={{ flexShrink: 0 }} />
                        <span>Группа</span>
                    </Flex>
                </Button>
                <Button mode={mode === "lecturer" ? "primary" : "secondary"} stretched style={{ flex: 1 }} onClick={() => setMode("lecturer")}>
                    <Flex gap={6} align="center" justify="center">
                        <GraduationCap size={ICON_SIZE} style={{ flexShrink: 0 }} />
                        <span>Преподаватель</span>
                    </Flex>
                </Button>
            </Flex>
            <Button mode={mode === "auditorium" ? "primary" : "secondary"} stretched onClick={() => setMode("auditorium")}>
                <Flex gap={6} align="center" justify="center">
                    <Building2 size={ICON_SIZE} style={{ flexShrink: 0 }} />
                    <span>Аудитория</span>
                </Flex>
            </Button>
        </div>
    );
}

function SavedBlock({ title, subtitle, onOpen }) {
    if (!title) return null;
    return (
        <CellList
            mode="island"
            filled
            header={(
                <CellHeader titleStyle="caps">
                    <Flex gap={6} align="center">
                        <Bookmark size={16} style={{ flexShrink: 0 }} />
                        <span>Сохранено</span>
                    </Flex>
                </CellHeader>
            )}
        >
            <CellSimple
                title={title}
                showChevron
                onClick={onOpen}
            />
        </CellList>
    );
}

function SavedList({ items, getTitle, onOpen, onRemove }) {
    if (!Array.isArray(items) || !items.length) return null;
    return (
        <CellList
            mode="island"
            filled
            header={(
                <CellHeader titleStyle="caps">
                    <Flex gap={6} align="center">
                        <Bookmark size={16} style={{ flexShrink: 0 }} />
                        <span>Сохранено</span>
                    </Flex>
                </CellHeader>
            )}
        >
            {items.map((item) => (
                <CellSimple
                    key={item.key}
                    title={getTitle(item)}
                    showChevron
                    onClick={() => onOpen(item)}
                    after={(
                        <Flex gap={6} align="center">
                            {item?.link ? (
                                <IconButton
                                    mode="secondary"
                                    aria-label="Открыть ссылку"
                                    onClick={(e) => {
                                        e?.stopPropagation?.();
                                        WebApp?.openLink?.(item.link);
                                        if (!WebApp?.openLink) window.open(item.link, "_blank", "noopener,noreferrer");
                                    }}
                                >
                                    <ExternalLink size={ICON_SIZE} />
                                </IconButton>
                            ) : null}
                            <IconButton
                                mode="secondary"
                                aria-label="Удалить"
                                onClick={(e) => {
                                    e?.stopPropagation?.();
                                    onRemove(item);
                                }}
                            >
                                <X size={ICON_SIZE} />
                            </IconButton>
                        </Flex>
                    )}
                />
            ))}
        </CellList>
    );
}

function LoadingCenter() {
    return (
        <Flex justify="center" style={{ padding: "16px 0" }}>
            <Spinner size={24} />
        </Flex>
    );
}

export default function App() {
    const [screen, setScreen] = React.useState("select"); // select | schedule
    const [mode, setMode] = React.useState("group"); // group | lecturer | auditorium

    const [authChecked, setAuthChecked] = React.useState(false);
    const [authError, setAuthError] = React.useState(null);
    const userLine = INIT_DATA ? "Открыто внутри MAX" : DEV_USER_ID ? "Dev режим" : "Откройте мини‑приложение внутри MAX";

    const [savedGroup, setSavedGroup] = React.useState(null);
    const [savedLecturer, setSavedLecturer] = React.useState(null);
    const [savedAuditorium, setSavedAuditorium] = React.useState(null);
    const [savedGroups, setSavedGroups] = React.useState([]);
    const [savedLecturers, setSavedLecturers] = React.useState([]);

    const [query, setQuery] = React.useState("");
    const [results, setResults] = React.useState([]);
    const [resultsLoading, setResultsLoading] = React.useState(false);
    const [resultsError, setResultsError] = React.useState(null);

    const [schedule, setSchedule] = React.useState(null);
    const [scheduleLoading, setScheduleLoading] = React.useState(false);
    const [scheduleError, setScheduleError] = React.useState(null);
    const [weekOffset, setWeekOffset] = React.useState(0);
    const [scheduleUnavailable, setScheduleUnavailable] = React.useState(false);

    const startParamHandledRef = React.useRef(false);
    const [calendarOpen, setCalendarOpen] = React.useState(false);
    const [calendarMonth, setCalendarMonth] = React.useState(() => new Date());
    const [pickedDate, setPickedDate] = React.useState(() => {
        return formatDateToYmd(new Date());
    });

    const toUtcDayNumber = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

    const weekMonday = (date) => {
        const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
        const dow = d.getDay();
        const mondayOffset = dow === 0 ? -6 : 1 - dow;
        d.setDate(d.getDate() + mondayOffset);
        d.setHours(12, 0, 0, 0);
        return d;
    };

    React.useEffect(() => {
        if (!calendarOpen) return;
        const onKeyDown = (e) => {
            if (e.key === "Escape") setCalendarOpen(false);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [calendarOpen]);

    React.useEffect(() => {
        if (!calendarOpen) return;
        const selected = parseYmdToDate(pickedDate) || new Date();
        setCalendarMonth(selected);
    }, [calendarOpen, pickedDate]);

    React.useEffect(() => {
        WebApp?.ready?.();
        WebApp?.BackButton?.onClick?.(() => setScreen("select"));
        WebApp?.BackButton?.hide?.();
    }, []);

    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                await api("/api/schedule/health");
                if (cancelled) return;
                setScheduleUnavailable(false);
            } catch (err) {
                if (cancelled) return;
                const unavailable = err?.status === 503 || err?.status === 0 || err?.code === "NETWORK";
                if (unavailable) setScheduleUnavailable(true);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    React.useEffect(() => {
        if (!WebApp?.BackButton) return;
        if (screen === "schedule") WebApp.BackButton.show?.();
        else WebApp.BackButton.hide?.();
    }, [screen]);

    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            if (!INIT_DATA && !DEV_USER_ID) {
                setAuthError("Нет initData. Откройте мини‑приложение внутри MAX (или используйте ?devUserId=1 для локальной отладки).");
                setAuthChecked(true);
                return;
            }

            try {
                const data = await api("/api/me");
                if (cancelled) return;

                setAuthError(null);
                setSavedGroup(data?.saved?.group || null);
                setSavedLecturer(data?.saved?.lecturer || null);
                setSavedAuditorium(data?.saved?.auditorium || null);
                setSavedGroups(Array.isArray(data?.saved?.groups) ? data.saved.groups : []);
                setSavedLecturers(Array.isArray(data?.saved?.lecturers) ? data.saved.lecturers : []);
            } catch (err) {
                if (cancelled) return;
                const unavailable = err?.status === 503 || err?.status === 0 || err?.code === "NETWORK";
                if (unavailable) {
                    setScheduleUnavailable(true);
                    setAuthError(null);
                } else {
                    setAuthError(err?.message || "Ошибка авторизации");
                }
            } finally {
                if (cancelled) return;
                setAuthChecked(true);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    React.useEffect(() => {
        setQuery("");
        setResults([]);
        setResultsError(null);
    }, [mode]);

    React.useEffect(() => {
        const q = query.trim();
        if (scheduleUnavailable) {
            setResults([]);
            setResultsLoading(false);
            setResultsError(null);
            return;
        }
        if (!q) {
            setResults([]);
            setResultsLoading(false);
            setResultsError(null);
            return;
        }

        const controller = new AbortController();
        const t = setTimeout(() => {
            (async () => {
                setResultsLoading(true);
                setResultsError(null);
                try {
                    const endpoint = mode === "group"
                        ? "/api/search/groups"
                        : mode === "lecturer"
                            ? "/api/search/lecturers"
                            : "/api/search/auditoriums";
                    const data = await api(endpoint, {
                        params: { q, limit: 20 },
                        signal: controller.signal,
                    });
                    setResults(Array.isArray(data) ? data : []);
                } catch (err) {
                    if (controller.signal.aborted) return;
                    const unavailable = err?.status === 503 || err?.status === 0 || err?.code === "NETWORK";
                    if (unavailable) {
                        setScheduleUnavailable(true);
                        setResultsError(null);
                        setResults([]);
                    } else {
                        setResultsError(err?.message || "Ошибка поиска");
                    }
                } finally {
                    if (controller.signal.aborted) return;
                    setResultsLoading(false);
                }
            })();
        }, 250);

        return () => {
            controller.abort();
            clearTimeout(t);
        };
    }, [query, mode]);

    async function openSchedule(params, nextOffset = 0) {
        setScheduleUnavailable(false);
        setScreen("schedule");
        setScheduleLoading(true);
        setScheduleError(null);
        setWeekOffset(nextOffset);

        try {
            const data = await api("/api/schedule/week", {
                params: {
                    offset: nextOffset,
                    groupOid: params?.mode === "group" ? params.groupOid : undefined,
                    lecturerOid: params?.mode === "lecturer" ? params.lecturerOid : undefined,
                    auditoriumOid: params?.mode === "auditorium" ? params.auditoriumOid : undefined,
                },
            });
            setSchedule(data);
            setWeekOffset(Number.isFinite(data?.offset) ? data.offset : nextOffset);
        } catch (err) {
            const unavailable = err?.status === 503 || err?.status === 0 || err?.code === "NETWORK";
            if (unavailable) {
                setScheduleUnavailable(true);
                setSchedule(null);
                setScheduleError(null);
                setScreen("select");
                return;
            }

            setSchedule(null);
            setScheduleError(err?.message || "Не удалось загрузить расписание");
        } finally {
            setScheduleLoading(false);
        }
    }

    async function selectGroup(group) {
        const groupOid = Number(group?.groupOid);
        if (!groupOid) return;

        try {
            const resp = await api("/api/user/group", { method: "POST", body: { groupOid } });
            const title = resp?.group?.title || group?.title || String(groupOid);
            setSavedGroup({ groupOid, groupName: title, facultyOid: group?.facultyOid });
            setSavedGroups((prev) => {
                const list = Array.isArray(prev) ? prev : [];
                const next = [{ groupOid, groupName: title, facultyOid: group?.facultyOid }, ...list.filter(x => x?.groupOid !== groupOid)];
                return next.slice(0, 20);
            });
            await openSchedule({ mode: "group", groupOid }, 0);
        } catch (err) {
            setResultsError(err?.message || "Не удалось сохранить группу");
        }
    }

    async function selectLecturer(lecturer) {
        const lecturerOid = Number(lecturer?.lecturerOid);
        if (!lecturerOid) return;

        try {
            const resp = await api("/api/user/lecturer", { method: "POST", body: { lecturerOid } });
            const title = resp?.lecturer?.title || lecturer?.title || String(lecturerOid);
            setSavedLecturer({ lecturerOid, lecturerName: title });
            setSavedLecturers((prev) => {
                const list = Array.isArray(prev) ? prev : [];
                const next = [{ lecturerOid, lecturerName: title }, ...list.filter(x => x?.lecturerOid !== lecturerOid)];
                return next.slice(0, 20);
            });
            await openSchedule({ mode: "lecturer", lecturerOid }, 0);
        } catch (err) {
            setResultsError(err?.message || "Не удалось сохранить преподавателя");
        }
    }

    async function deleteSavedGroup(groupOid) {
        const id = Number(groupOid);
        if (!id) return;
        await api("/api/user/group/delete", { method: "POST", body: { groupOid: id } });
        setSavedGroups((prev) => (Array.isArray(prev) ? prev.filter(x => x?.groupOid !== id) : []));
        setSavedGroup((prev) => (Number(prev?.groupOid || 0) === id ? null : prev));
    }

    async function deleteSavedLecturer(lecturerOid) {
        const id = Number(lecturerOid);
        if (!id) return;
        await api("/api/user/lecturer/delete", { method: "POST", body: { lecturerOid: id } });
        setSavedLecturers((prev) => (Array.isArray(prev) ? prev.filter(x => x?.lecturerOid !== id) : []));
        setSavedLecturer((prev) => (Number(prev?.lecturerOid || 0) === id ? null : prev));
    }

    async function selectAuditorium(auditorium) {
        const auditoriumOid = Number(auditorium?.auditoriumOid);
        if (!auditoriumOid) return;

        try {
            const resp = await api("/api/user/auditorium", { method: "POST", body: { auditoriumOid } });
            const title = resp?.auditorium?.title || auditorium?.title || String(auditoriumOid);
            setSavedAuditorium({ auditoriumOid, auditoriumName: title });
            await openSchedule({ mode: "auditorium", auditoriumOid }, 0);
        } catch (err) {
            setResultsError(err?.message || "Не удалось сохранить аудиторию");
        }
    }

    React.useEffect(() => {
        if (!authChecked) return;
        if (startParamHandledRef.current) return;
        startParamHandledRef.current = true;

        const parsed = parseStartParam(getStartParamRaw());
        if (!parsed) return;

        (async () => {
            try {
                if (parsed.mode === "group" && parsed.groupOid) {
                    await api("/api/user/group", { method: "POST", body: { groupOid: parsed.groupOid } });
                    await openSchedule({ mode: "group", groupOid: parsed.groupOid }, 0);
                } else if (parsed.mode === "lecturer" && parsed.lecturerOid) {
                    await api("/api/user/lecturer", { method: "POST", body: { lecturerOid: parsed.lecturerOid } });
                    await openSchedule({ mode: "lecturer", lecturerOid: parsed.lecturerOid }, 0);
                } else if (parsed.mode === "auditorium" && parsed.auditoriumOid) {
                    await api("/api/user/auditorium", { method: "POST", body: { auditoriumOid: parsed.auditoriumOid } });
                    await openSchedule({ mode: "auditorium", auditoriumOid: parsed.auditoriumOid }, 0);
                }
            } catch {
                // ignore
            }
        })();
    }, [authChecked]);

    function renderResults() {
        if (resultsLoading) return <LoadingCenter />;

        if (resultsError) {
            return (
                <CellList
                    mode="island"
                    filled
                    header={(
                        <CellHeader titleStyle="caps">
                            <Flex gap={6} align="center">
                                <CircleAlert size={16} style={{ flexShrink: 0 }} />
                                <span>Ошибка</span>
                            </Flex>
                        </CellHeader>
                    )}
                >
                    <CellSimple title={resultsError} disabled />
                </CellList>
            );
        }

        if (!query.trim()) {
            return (
                <CellList
                    mode="island"
                    filled
                    header={(
                        <CellHeader titleStyle="caps">
                            <Flex gap={6} align="center">
                                <Search size={16} style={{ flexShrink: 0 }} />
                                <span>Результаты</span>
                            </Flex>
                        </CellHeader>
                    )}
                >
                    <CellSimple title="Введите запрос для поиска" disabled />
                </CellList>
            );
        }

        if (!results.length) {
            return (
                <CellList
                    mode="island"
                    filled
                    header={(
                        <CellHeader titleStyle="caps">
                            <Flex gap={6} align="center">
                                <Search size={16} style={{ flexShrink: 0 }} />
                                <span>Результаты</span>
                            </Flex>
                        </CellHeader>
                    )}
                >
                    <CellSimple title="Ничего не найдено" disabled />
                </CellList>
            );
        }

        return (
            <CellList
                mode="island"
                filled
                header={(
                    <CellHeader titleStyle="caps">
                        <Flex gap={6} align="center">
                            <Search size={16} style={{ flexShrink: 0 }} />
                            <span>Результаты</span>
                        </Flex>
                    </CellHeader>
                )}
            >
                {results.map((item) => {
                    const key = mode === "group"
                        ? `g:${item.groupOid}`
                        : mode === "lecturer"
                            ? `l:${item.lecturerOid}`
                            : `a:${item.auditoriumOid}`;
                    const title = item.title || "—";
                    const onClick = () => (
                        mode === "group"
                            ? selectGroup(item)
                            : mode === "lecturer"
                                ? selectLecturer(item)
                                : selectAuditorium(item)
                    );
                    return (
                        <CellSimple key={key} title={title} showChevron onClick={onClick} />
                    );
                })}
            </CellList>
        );
    }

    function renderSelectScreen() {
        const saved = mode === "group" ? savedGroup : mode === "lecturer" ? savedLecturer : savedAuditorium;
        const savedTitle = mode === "group"
            ? saved?.groupName
            : mode === "lecturer"
                ? saved?.lecturerName
                : saved?.auditoriumName;
        const savedSubtitle = "Нажмите, чтобы открыть расписание";
        const onSavedOpen = () => {
            if (mode === "group" && saved?.groupOid) return openSchedule({ mode: "group", groupOid: saved.groupOid }, 0);
            if (mode === "lecturer" && saved?.lecturerOid) return openSchedule({ mode: "lecturer", lecturerOid: saved.lecturerOid }, 0);
            if (mode === "auditorium" && saved?.auditoriumOid) return openSchedule({ mode: "auditorium", auditoriumOid: saved.auditoriumOid }, 0);
        };

        if (scheduleUnavailable) {
            return (
                <Panel mode="primary" centeredX centeredY style={{ minHeight: "100%" }}>
                    <Container fullWidth className="app-container app-container--select">
                        <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "center", padding: "24px 0" }}>
                            <Frown size={44} />
                            <Typography.Title variant="large-strong" style={{ textAlign: "center" }}>
                                Сервер сейчас недоступен
                            </Typography.Title>
                            <Typography.Body variant="small" style={{ textAlign: "center", opacity: 0.8 }}>
                                Попробуйте позднее
                            </Typography.Body>
                            <Button stretched mode="secondary" onClick={() => window.location.reload()}>
                                Обновить
                            </Button>
                        </div>
                    </Container>
                </Panel>
            );
        }

	        return (
	            <Panel mode="primary" style={{ minHeight: "100%" }}>
	                <Container fullWidth className="app-container app-container--select">
	                    <div style={{ paddingTop: 6, paddingBottom: 8 }}>
	                        <Typography.Title variant="large-strong">
	                            <Flex gap={8} align="center">
	                                <CalendarDays size={22} style={{ flexShrink: 0 }} />
	                                <span>Расписание</span>
                            </Flex>
                        </Typography.Title>
                    </div>

                    {authError ? (
                        <CellList
                            mode="island"
                            filled
                            header={(
                                <CellHeader titleStyle="caps">
                                    <Flex gap={6} align="center">
                                        <CircleAlert size={16} style={{ flexShrink: 0 }} />
                                        <span>Важно</span>
                                    </Flex>
                                </CellHeader>
                            )}
                        >
                            <CellSimple
                                title="Откройте мини‑приложение внутри MAX"
                                subtitle={authError}
                                disabled
                            />
                        </CellList>
                    ) : null}

                    <ModeSwitch mode={mode} setMode={setMode} />

                    {mode === "group" ? (
                        <SavedList
                            items={(savedGroups || []).map(g => ({
                                ...g,
                                key: `g:${g.groupOid}`,
                                link: g?.groupOid ? buildStartAppLink(`g_${g.groupOid}`) : "",
                            }))}
                            getTitle={(g) => g.groupName || String(g.groupOid)}
                            onOpen={(g) => openSchedule({ mode: "group", groupOid: g.groupOid }, 0)}
                            onRemove={(g) => deleteSavedGroup(g.groupOid).catch(() => null)}
                        />
                    ) : mode === "lecturer" ? (
                        <SavedList
                            items={(savedLecturers || []).map(l => ({
                                ...l,
                                key: `l:${l.lecturerOid}`,
                                link: l?.lecturerOid ? buildStartAppLink(`l_${l.lecturerOid}`) : "",
                            }))}
                            getTitle={(l) => l.lecturerName || String(l.lecturerOid)}
                            onOpen={(l) => openSchedule({ mode: "lecturer", lecturerOid: l.lecturerOid }, 0)}
                            onRemove={(l) => deleteSavedLecturer(l.lecturerOid).catch(() => null)}
                        />
                    ) : (
                        <SavedBlock title={savedTitle} subtitle={savedSubtitle} onOpen={onSavedOpen} />
                    )}

                    <CellList
                        mode="island"
                        filled
                        header={(
                            <CellHeader titleStyle="caps">
                                <Flex gap={6} align="center">
                                    <Search size={16} style={{ flexShrink: 0 }} />
                                    <span>Поиск</span>
                                </Flex>
                            </CellHeader>
                        )}
                    >
                        <SearchInput
                            value={query}
                            placeholder={
                                mode === "group"
                                    ? "Группа (например, 3508)"
                                    : mode === "lecturer"
                                        ? "Преподаватель (например, Иванов)"
                                        : "Аудитория (например, К1/212)"
                            }
                            onChange={(e) => setQuery(e.target.value)}
                        />
                    </CellList>

	                    {renderResults()}

	                    <div className="select-footer-note">
	                        <Typography.Body variant="small">
	                            Выбор сохраняется для вашего аккаунта. Можно открыть расписание по сохранённой группе/преподавателю/аудитории.
	                        </Typography.Body>
	                    </div>
	                </Container>
            </Panel>
        );
    }

    function renderScheduleBody() {
        if (scheduleLoading) {
            return (
                <Panel mode="primary" centeredX centeredY style={{ minHeight: "100%" }}>
                    <Spinner size={28} />
                </Panel>
            );
        }

        if (scheduleError) {
            return (
                <CellList
                    mode="island"
                    filled
                    header={(
                        <CellHeader titleStyle="caps">
                            <Flex gap={6} align="center">
                                <CircleAlert size={16} style={{ flexShrink: 0 }} />
                                <span>Ошибка</span>
                            </Flex>
                        </CellHeader>
                    )}
                >
                    <CellSimple title={scheduleError} disabled />
                </CellList>
            );
        }

        if (!schedule?.days?.length) {
            return (
                <CellList mode="island" filled>
                    <CellSimple title="Нет данных" />
                </CellList>
            );
        }

        return (
            <>
                {schedule.days.map((day, dayIdx) => {
                    const lessons = Array.isArray(day.lessons) ? day.lessons : [];

	                    const renderGroupsLine = (groups, label) => {
	                        const list = Array.isArray(groups) ? groups.filter(Boolean) : [];
	                        if (!list.length) return null;
	                        const labelText = String(label || "").trim();
	                        const links = list.map((g, idx) => {
	                            const oid = Number(g?.groupOid || 0);
	                            const number = String(g?.number || "").trim() || String(oid || "").trim();
	                            const href = oid ? buildStartAppLink(`g_${oid}`) : "";
	                            const clickable = Boolean(oid);

                            const onClick = (e) => {
                                e?.preventDefault?.();
                                e?.stopPropagation?.();
                                if (oid) openSchedule({ mode: "group", groupOid: oid }, 0);
                                else if (href) WebApp?.openLink?.(href);
                            };

                            return (
                                <span key={`${oid || number}:${idx}`}>
                                    {idx ? ", " : ""}
                                    {clickable ? (
                                        <a className="lesson-link" href={href || undefined} onClick={onClick}>
                                            {number}
                                        </a>
                                    ) : (
                                        <span>{number}</span>
                                    )}
                                </span>
                            );
	                        });

	                        return (
	                            <div className="lesson-meta-row">
	                                <Users size={14} className="lesson-meta-icon" />
	                                <span className="lesson-meta-prefix">{labelText}</span>{" "}
	                                {links}
	                            </div>
	                        );
	                    };

                    const renderGroupLines = (groups) => {
                        const list = Array.isArray(groups) ? groups.filter(Boolean) : [];
                        if (!list.length) return [];
                        const plainGroups = list.filter(g => (g?.kind || "group") === "group");
                        const subGroups = list.filter(g => g?.kind === "subgroup");

                        const lines = [];
                        if (plainGroups.length) {
                            lines.push(renderGroupsLine(plainGroups, plainGroups.length > 1 ? "Группы: " : "Группа: "));
                        }
                        if (subGroups.length) {
                            lines.push(renderGroupsLine(subGroups, subGroups.length > 1 ? "Группы: " : "Группа: "));
                        }
                        return lines.filter(Boolean);
                    };

	                    const renderAuditoriumLine = (auditorium, building) => {
	                        const oid = Number(auditorium?.auditoriumOid || 0);
	                        const label = String(auditorium?.label || "").trim();
	                        if (!oid || !label) return null;

	                        const href = buildStartAppLink(`a_${oid}`);
	                        const buildingLabel = String(building || "").trim();
	                        const prefix = buildingLabel ? `${buildingLabel},` : "";
	                        const onClick = (e) => {
	                            e?.preventDefault?.();
	                            e?.stopPropagation?.();
	                            openSchedule({ mode: "auditorium", auditoriumOid: oid }, 0);
	                        };

	                        return (
	                            <div className="lesson-meta-row">
	                                <Building2 size={14} className="lesson-meta-icon" />
	                                <span className="lesson-meta-prefix">Кабинет:</span>{" "}
	                                {prefix ? <span>{prefix}</span> : null}{" "}
	                                <a className="lesson-link" href={href || undefined} onClick={onClick}>
	                                    {label}
	                                </a>
	                            </div>
	                        );
	                    };

                    return (
                        <div key={day.date} className="day-block" style={dayIdx ? { marginTop: 12 } : undefined}>
                            <CellList
                                mode="island"
                                filled
                                header={
                                    <div className="day-list-header">
                                        <CellHeader titleStyle="caps">{day.label || day.date}</CellHeader>
                                    </div>
                                }
                            >
	                                {lessons.length ? (
	                                    lessons.map((l, idx) => {
	                                        const overline = (
	                                            <span className="lesson-overline">
	                                                <Clock size={14} className="lesson-overline-icon" />
	                                                <span>{l.begin}–{l.end}</span>
	                                            </span>
	                                        );
	                                        const meta = [];
	                                        if (l.kind) meta.push(<div key="kind">{l.kind}</div>);
	                                        if (schedule.mode !== "lecturer" && l.lecturer) {
	                                            const oid = Number(l?.lecturerOid || 0);
	                                            const href = oid ? buildStartAppLink(`l_${oid}`) : "";
	                                            const onClick = (e) => {
	                                                e?.preventDefault?.();
	                                                e?.stopPropagation?.();
	                                                if (oid) openSchedule({ mode: "lecturer", lecturerOid: oid }, 0);
	                                                else if (href) WebApp?.openLink?.(href);
	                                            };
	                                            meta.push(
	                                                <div key="lecturer" className="lesson-meta-row">
	                                                    <GraduationCap size={14} className="lesson-meta-icon" />
	                                                    <span className="lesson-meta-prefix">Преподаватель:</span>{" "}
	                                                    {oid ? (
	                                                        <a className="lesson-link" href={href || undefined} onClick={onClick}>
	                                                            {l.lecturer}
	                                                        </a>
	                                                    ) : (
	                                                        <span>{l.lecturer}</span>
	                                                    )}
	                                                </div>,
	                                            );
	                                        }
                                        if (schedule.mode === "lecturer" || schedule.mode === "auditorium") {
                                            const groupLines = renderGroupLines(l.groups);
                                            groupLines.forEach((line, i) => meta.push(<div key={`groups:${i}`}>{line}</div>));
                                        }
                                        if (schedule.mode !== "auditorium") {
                                            const audLine = renderAuditoriumLine(l.auditorium, l.building);
                                            if (audLine) meta.push(<div key="aud">{audLine}</div>);
                                            else if (l.place) meta.push(<div key="place">{l.place}</div>);
	                                        } else if (l.place) {
	                                            meta.push(
	                                                <div key="place" className="lesson-meta-row">
	                                                    <Building2 size={14} className="lesson-meta-icon" />
	                                                    <span>{l.place}</span>
	                                                </div>,
	                                            );
	                                        }

                                        const subtitle = meta.length ? <div className="lesson-meta">{meta}</div> : undefined;

                                        return (
                                            <CellSimple
                                                key={`${day.date}:${idx}`}
                                                overline={overline}
                                                title={l.discipline || "—"}
                                                subtitle={subtitle}
                                            />
                                        );
                                    })
                                ) : (
                                    <CellSimple title="занятий нет" />
                                )}
                            </CellList>
                        </div>
                    );
                })}
            </>
        );
    }

    function renderScheduleScreen() {
        const title = schedule?.target?.title || "Расписание";
        const weekLabel = schedule?.label ? `с ${schedule.label}` : "Неделя";

        const targetIcon = schedule?.mode === "lecturer"
            ? GraduationCap
            : schedule?.mode === "auditorium"
                ? Building2
                : schedule?.mode === "group"
                    ? Users
                    : CalendarDays;

        const canNavigate = !scheduleLoading && !scheduleError && Boolean(schedule?.target);
        const linkPayload = schedule?.mode === "group"
            ? (schedule?.target?.groupOid ? `g_${schedule.target.groupOid}` : "")
            : schedule?.mode === "lecturer"
                ? (schedule?.target?.lecturerOid ? `l_${schedule.target.lecturerOid}` : "")
                : schedule?.mode === "auditorium"
                    ? (schedule?.target?.auditoriumOid ? `a_${schedule.target.auditoriumOid}` : "")
                    : "";
        const deepLink = linkPayload ? buildStartAppLink(linkPayload) : "";
        const targetParams = schedule?.mode === "lecturer"
            ? { mode: "lecturer", lecturerOid: schedule?.target?.lecturerOid }
            : schedule?.mode === "auditorium"
                ? { mode: "auditorium", auditoriumOid: schedule?.target?.auditoriumOid }
                : { mode: "group", groupOid: schedule?.target?.groupOid };

        const jumpToDate = (selected) => {
            if (!(selected instanceof Date) || Number.isNaN(selected.getTime())) return;
            const v = formatDateToYmd(selected);
            if (v) setPickedDate(v);

            const baseMonday = weekMonday(new Date());
            const selectedMonday = weekMonday(selected);
            const offset = Math.floor((toUtcDayNumber(selectedMonday) - toUtcDayNumber(baseMonday)) / 7);

            openSchedule(targetParams, offset);
        };

        const selectedDateObj = parseYmdToDate(pickedDate) || new Date();

        return (
            <Panel mode="primary" style={{ minHeight: "100%" }}>
                <Container fullWidth className="app-container">
                    <CellList mode="island" filled>
                        <CellSimple
                            title={(
                                <Typography.Title variant="medium-strong">
                                    <Flex gap={8} align="center">
                                        {targetIcon ? React.createElement(targetIcon, { size: 20, style: { flexShrink: 0 } }) : null}
                                        <span>{title}</span>
                                    </Flex>
                                </Typography.Title>
                            )}
                            after={deepLink ? (
                                <IconButton
                                    mode="secondary"
                                    aria-label="Открыть ссылку"
                                    onClick={() => {
                                        WebApp?.openLink?.(deepLink);
                                        if (!WebApp?.openLink) window.open(deepLink, "_blank", "noopener,noreferrer");
                                    }}
                                >
                                    <ExternalLink size={ICON_SIZE} />
                                </IconButton>
                            ) : undefined}
                        />
                        <Flex gap={8} align="center" justify="space-between" style={{ padding: "0 8px 12px" }}>
                            <IconButton
                                mode="secondary"
                                disabled={!canNavigate}
                                onClick={() => openSchedule(targetParams, weekOffset - 1)}
                                aria-label="Предыдущая неделя"
                            >
                                <ChevronLeft size={ICON_SIZE} />
                            </IconButton>
                            <Flex gap={6} align="center" justify="center" style={{ flex: 1 }}>
                                <Typography.Body variant="small-strong">{weekLabel}</Typography.Body>
                                <IconButton
                                    mode="secondary"
                                    disabled={!canNavigate}
                                    onClick={() => setCalendarOpen(true)}
                                    aria-label="Выбрать дату"
                                >
                                    <CalendarDays size={ICON_SIZE} />
                                </IconButton>
                            </Flex>
                            <IconButton
                                mode="secondary"
                                disabled={!canNavigate}
                                onClick={() => openSchedule(targetParams, weekOffset + 1)}
                                aria-label="Следующая неделя"
                            >
                                <ChevronRight size={ICON_SIZE} />
                            </IconButton>
                        </Flex>
                    </CellList>

                    <div style={{ height: 16 }} />

                    {renderScheduleBody()}
                </Container>

                {calendarOpen ? (
                    <div className="calendar-overlay" onClick={() => setCalendarOpen(false)} role="presentation">
                        <div className="calendar-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Выбор даты">
                            <Flex align="center" justify="space-between" style={{ padding: "6px 6px 10px" }}>
                                <Typography.Body variant="small-strong">Выберите дату</Typography.Body>
                                <IconButton mode="secondary" onClick={() => setCalendarOpen(false)} aria-label="Закрыть">
                                    <X size={ICON_SIZE} />
                                </IconButton>
                            </Flex>

                            <DayPicker
                                mode="single"
                                selected={selectedDateObj}
                                onSelect={(d) => {
                                    if (!d) return;
                                    setCalendarOpen(false);
                                    jumpToDate(d);
                                }}
                                month={calendarMonth}
                                onMonthChange={setCalendarMonth}
                                weekStartsOn={1}
                                showOutsideDays
                                fixedWeeks
                                locale={ru}
                            />
                        </div>
                    </div>
                ) : null}
            </Panel>
        );
    }

    return screen === "schedule" ? renderScheduleScreen() : renderSelectScreen();
}
