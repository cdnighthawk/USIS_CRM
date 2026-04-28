import React, { useState, useEffect } from 'react';
import axios from 'axios';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';

interface Props {
  userRole: string | null;
}

const CalendarView: React.FC<Props> = ({ userRole }) => {
  const [events, setEvents] = useState<any[]>([]);
  useEffect(() => {
    axios.get('/api/projects').then(res => {
      setEvents(res.data.map((project: any) => ({
        title: project.name,
        date: project.due_date
      })));
    });
  }, []);

  return (
    <FullCalendar
      plugins={[dayGridPlugin]}
      initialView="dayGridMonth"
      events={events}
    />
  );
};

export default CalendarView;