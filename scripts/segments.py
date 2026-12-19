"""Get monthly speeds between MTA timepoints at a consistent reporting grain."""

from concurrent.futures import ThreadPoolExecutor

from build import MONTHS
from fetch import soda


def month(key):
    y, m = key.split("-")
    # Sum distance and travel time with equal weight per observed trip.
    soda(
        "segments/" + key,
        "kufs-yh3x",
        90000,
        select=(
            "route_id,timepoint_stop_id as a,next_timepoint_stop_id as b,"
            "case(day_of_week in ('Saturday','Sunday'),1,true,0) as wk,"
            "case(hour_of_day in (7,8,16,17,18),0,true,1) as p,"
            "sum(road_distance*bus_trip_count) as miles,"
            "sum(average_travel_time*bus_trip_count) as minutes,"
            "sum(bus_trip_count) as trips,count(*) as samples"
        ),
        where=(
            f"year={int(y)} and month={int(m)} and route_type != 'School' "
            "and road_distance > 0 and average_travel_time > 0 and bus_trip_count > 0"
        ),
        group="route_id,timepoint_stop_id,next_timepoint_stop_id,wk,p",
    )


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(month, MONTHS))
