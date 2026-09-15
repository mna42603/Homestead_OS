import {describe,expect,it} from "vitest";
import {weatherDescription,weatherLocationCandidates} from "./weatherClient";
describe("Open-Meteo weather codes",()=>{it("maps common codes to plain language",()=>{expect(weatherDescription(0)).toBe("Clear sky");expect(weatherDescription(63)).toBe("Rain or drizzle");expect(weatherDescription(95)).toBe("Thunderstorms")})});
describe("weather location candidates",()=>{
 it("uses the separate ZIP when an address cannot supply a city",()=>{expect(weatherLocationCandidates({locationMode:"address",address:"123 Farm Road",postalCode:"50010-1234"} as never)).toEqual(["50010"])});
 it("normalizes ZIP+4 for postal lookup",()=>{expect(weatherLocationCandidates({locationMode:"postal",postalCode:"50010-1234"} as never)).toEqual(["50010"])});
 it("reduces a street address to city/state and ZIP candidates",()=>{expect(weatherLocationCandidates({locationMode:"address",address:"123 Farm Rd, Fredericksburg, TX 78624"} as never)).toEqual(["Fredericksburg, TX","78624","Fredericksburg"])});
 it("normalizes full state names for provider geocoding",()=>{expect(weatherLocationCandidates({locationMode:"address",address:"Sulphur Springs, Arkansas"} as never)[0]).toBe("Sulphur Springs, AR")});
});
