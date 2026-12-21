import { db } from '$lib/server/db/index';
import { openingHours, appointments, appointmentAddOns, blockedTimes, staffSchedules, users, services } from '$lib/server/db/schema';
import { eq, and, ne, sql, inArray, isNull } from 'drizzle-orm';
import { getShopClosureWindows, getStaffTimeOffWindows } from '$lib/server/scheduling';
import { generateDynamicSlots, timeToMinutes } from '$lib/server/availability-slots';
import type { RequestHandler } from './$types';

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function isWithinBookingWindow(date: Date): boolean {
  const today = startOfLocalDay(new Date());
  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + 10 * 7);

  return date >= today && date <= maxDate;
}

export const GET: RequestHandler = async ({ url, locals }) => {
  const dateStr = url.searchParams.get('date');
  const staffIdParam = url.searchParams.get('staffId');
  const allBarbersParam = url.searchParams.get('allBarbers');
  const serviceIdParam = url.searchParams.get('serviceId');
  const durationParam = url.searchParams.get('duration');
  const excludeAppointmentParam = url.searchParams.get('excludeAppointmentId');

  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return new Response(JSON.stringify({ error: 'Ongeldig datumformaat' }), { status: 400 });
  }

  const staffId = staffIdParam ? parseInt(staffIdParam, 10) : null;
  const combineAllBarbers = allBarbersParam === 'true';
  const serviceId = serviceIdParam ? parseInt(serviceIdParam, 10) : null;
  const requestedExcludeId = excludeAppointmentParam ? parseInt(excludeAppointmentParam, 10) : null;
  const excludeAppointmentId = locals.user && locals.user.role !== 'staff' && requestedExcludeId
    ? requestedExcludeId
    : null;

  if (staffId) {
    const [staff] = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.id, staffId), eq(users.isBarber, true), eq(users.isActive, true), isNull(users.deletedAt))).limit(1);
    if (!staff) return new Response(JSON.stringify({ slots: [] }), { headers: { 'Content-Type': 'application/json' } });
  }

  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year, month - 1, day);

  if (!isWithinBookingWindow(date)) {
    return new Response(JSON.stringify({ date: dateStr, slots: [] }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const dayOfWeek = date.getDay() === 0 ? 7 : date.getDay();

  // Fetch service duration if serviceId is provided
  let serviceDuration = 30;
  if (serviceId) {
    const serviceResult = await db
      .select({ duration: services.duration })
      .from(services)
      .where(eq(services.id, serviceId));
    if (serviceResult.length > 0) {
      serviceDuration = serviceResult[0].duration || 30;
    }
  }

  const requestedDuration = durationParam ? parseInt(durationParam, 10) : null;
  if (requestedDuration && requestedDuration > 0 && requestedDuration <= 480) {
    serviceDuration = requestedDuration;
  }

  // Get current date/time to filter out past slots
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const isToday = dateStr === todayStr;
  const currentTimeMinutes = now.getHours() * 60 + now.getMinutes();


  // Get business opening hours for this day
  const businessHours = await db
    .select()
    .from(openingHours)
    .where(and(eq(openingHours.dayOfWeek, dayOfWeek), eq(openingHours.isActive, true)));

  if (businessHours.length === 0) {
    return new Response(JSON.stringify({ date: dateStr, slots: [] }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const businessOpenTime = businessHours[0].openTime;
  const businessCloseTime = businessHours[0].closeTime;
  const businessOpenMins = timeToMinutes(businessOpenTime);
  const businessCloseMins = timeToMinutes(businessCloseTime);

  const shopClosure = await getShopClosureWindows(dateStr);
  if (shopClosure.fullDay) {
    return new Response(JSON.stringify({ date: dateStr, slots: [], closed: true }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // Get global blocked times
  const blocked = await db
    .select({ timeSlot: blockedTimes.timeSlot })
    .from(blockedTimes)
    .where(sql`${blockedTimes.date} = ${dateStr}`);
  const globalBlockedTimes = blocked.map(b => b.timeSlot);

  // COMBINE ALL BARBERS MODE
  if (combineAllBarbers && !staffId) {

    const allBarbers = await db
      .select({ id: users.id })
      .from(users)
      .where(and(inArray(users.role, ['owner', 'manager', 'staff']), eq(users.isBarber, true), eq(users.isActive, true), isNull(users.deletedAt)));

    if (allBarbers.length === 0) {
      return new Response(JSON.stringify({ date: dateStr, slots: [] }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const barberIds = allBarbers.map(b => b.id);
    const slotAvailability = new Map<string, number[]>();

    for (const barberId of barberIds) {
      const timeOff = await getStaffTimeOffWindows(barberId, dateStr);
      if (timeOff.fullDay) continue;

      const staffSchedule = await db
        .select()
        .from(staffSchedules)
        .where(
          and(
            eq(staffSchedules.staffId, barberId),
            eq(staffSchedules.dayOfWeek, dayOfWeek),
            eq(staffSchedules.isActive, true)
          )
        );

      if (staffSchedule.length === 0 || !staffSchedule[0].openTime || !staffSchedule[0].closeTime) {
        continue;
      }

      const staffOpenMins = timeToMinutes(staffSchedule[0].openTime!);
      const staffCloseMins = timeToMinutes(staffSchedule[0].closeTime!);
      const effectiveOpenMins = Math.max(staffOpenMins, businessOpenMins);
      const effectiveCloseMins = Math.min(staffCloseMins, businessCloseMins);

      if (effectiveOpenMins >= effectiveCloseMins) {
        continue;
      }

      // Get existing appointments for this barber
      const bookingConditions = [
        sql`${appointments.date} = ${dateStr}`,
        ne(appointments.status, 'cancelled'),
        eq(appointments.staffId, barberId)
      ];
      if (excludeAppointmentId) bookingConditions.push(ne(appointments.id, excludeAppointmentId));

    const booked = await db
      .select({
        id: appointments.id,
        timeSlot: appointments.timeSlot,
        serviceId: appointments.serviceId
      })
        .from(appointments)
        .where(and(...bookingConditions));

      // Get duration for each appointment
      const appointmentsWithDuration: { timeSlot: string; duration: number }[] = [];
      for (const booking of booked) {
        const serviceResult = await db
          .select({ duration: services.duration })
          .from(services)
          .where(eq(services.id, booking.serviceId));
        const addOns = await db
          .select({ duration: appointmentAddOns.duration })
          .from(appointmentAddOns)
          .where(eq(appointmentAddOns.appointmentId, booking.id));
        const duration =
          (serviceResult.length > 0 ? serviceResult[0].duration : 30) +
          addOns.reduce((sum, addOn) => sum + addOn.duration, 0);
        appointmentsWithDuration.push({ timeSlot: booking.timeSlot, duration });
      }

      // Generate dynamic slots for this barber
      const barberSlots = generateDynamicSlots(
        effectiveOpenMins,
        effectiveCloseMins,
        appointmentsWithDuration,
        globalBlockedTimes,
        serviceDuration,
        isToday,
        currentTimeMinutes,
        [...shopClosure.intervals, ...timeOff.intervals]
      );

      // Add this barber to available slots
      for (const slot of barberSlots) {
        if (slot.available) {
          const availableBarbers = slotAvailability.get(slot.time) || [];
          availableBarbers.push(barberId);
          slotAvailability.set(slot.time, availableBarbers);
        }
      }
    }

    // Build final slots list from combined availability
    const allTimes = new Set<string>();
    for (const [time, barbers] of slotAvailability) {
      if (barbers.length > 0) {
        allTimes.add(time);
      }
    }

    const slots = Array.from(allTimes)
      .sort()
      .map(time => ({ time, available: true }));


    return new Response(JSON.stringify({ date: dateStr, slots, combinedMode: true }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // SINGLE BARBER MODE
  if (staffId) {
    const timeOff = await getStaffTimeOffWindows(staffId, dateStr);
    if (timeOff.fullDay) {
      return new Response(JSON.stringify({ date: dateStr, slots: [], unavailable: true }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const staffSchedule = await db
      .select()
      .from(staffSchedules)
      .where(
        and(
          eq(staffSchedules.staffId, staffId),
          eq(staffSchedules.dayOfWeek, dayOfWeek),
          eq(staffSchedules.isActive, true)
        )
      );

    if (staffSchedule.length === 0 || !staffSchedule[0].openTime || !staffSchedule[0].closeTime) {
      return new Response(JSON.stringify({ date: dateStr, slots: [] }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const staffOpenMins = timeToMinutes(staffSchedule[0].openTime!);
    const staffCloseMins = timeToMinutes(staffSchedule[0].closeTime!);
    const effectiveOpenMins = Math.max(staffOpenMins, businessOpenMins);
    const effectiveCloseMins = Math.min(staffCloseMins, businessCloseMins);

    if (effectiveOpenMins >= effectiveCloseMins) {
      return new Response(JSON.stringify({ date: dateStr, slots: [] }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Get existing appointments
    const bookingConditions = [
      sql`${appointments.date} = ${dateStr}`,
      ne(appointments.status, 'cancelled'),
      eq(appointments.staffId, staffId)
    ];
    if (excludeAppointmentId) bookingConditions.push(ne(appointments.id, excludeAppointmentId));

      const booked = await db
        .select({
          id: appointments.id,
          timeSlot: appointments.timeSlot,
          serviceId: appointments.serviceId
        })
      .from(appointments)
      .where(and(...bookingConditions));

    // Get duration for each appointment
    const appointmentsWithDuration: { timeSlot: string; duration: number }[] = [];
    for (const booking of booked) {
      const serviceResult = await db
        .select({ duration: services.duration })
        .from(services)
        .where(eq(services.id, booking.serviceId));
      const addOns = await db
        .select({ duration: appointmentAddOns.duration })
        .from(appointmentAddOns)
        .where(eq(appointmentAddOns.appointmentId, booking.id));
      const duration =
        (serviceResult.length > 0 ? serviceResult[0].duration : 30) +
        addOns.reduce((sum, addOn) => sum + addOn.duration, 0);
      appointmentsWithDuration.push({ timeSlot: booking.timeSlot, duration });
    }


    // Generate dynamic slots
    const slots = generateDynamicSlots(
      effectiveOpenMins,
      effectiveCloseMins,
      appointmentsWithDuration,
      globalBlockedTimes,
      serviceDuration,
      isToday,
      currentTimeMinutes,
      [...shopClosure.intervals, ...timeOff.intervals]
    );


    return new Response(JSON.stringify({ date: dateStr, slots }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // No staff selected: use the same start interval and respect treatment duration.
  const slots = generateDynamicSlots(
    businessOpenMins,
    businessCloseMins,
    [],
    globalBlockedTimes,
    serviceDuration,
    isToday,
    currentTimeMinutes,
    shopClosure.intervals
  );

  return new Response(JSON.stringify({ date: dateStr, slots }), {
    headers: { 'Content-Type': 'application/json' }
  });
};
