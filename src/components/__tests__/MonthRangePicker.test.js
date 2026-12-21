import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MonthRangePicker from '../MonthRangePicker.vue'

function mountPicker(start = '2026-01', end = '2026-12', props = {}) {
  return mount(MonthRangePicker, { props: { start, end, ...props } })
}

const lastUpdate = (wrapper) => [wrapper.emitted('update:start').at(-1)[0], wrapper.emitted('update:end').at(-1)[0]]
const pill = (wrapper, label) => wrapper.findAll('button[aria-pressed]').find((button) => button.text() === label)

async function openQuickRanges(wrapper) {
  await wrapper
    .findAll('button')
    .find((button) => button.text().includes('Quick ranges'))
    .trigger('click')
}

describe('MonthRangePicker quick ranges', () => {
  it('opens on the year the period starts in, with that period marked', async () => {
    const wrapper = mountPicker('2025-01', '2025-12')
    await openQuickRanges(wrapper)

    expect(wrapper.text()).toContain('2025')
    expect(pill(wrapper, 'Full year').attributes('aria-pressed')).toBe('true')
  })

  it('sets a quarter and reports that a quick range was chosen', async () => {
    const wrapper = mountPicker()
    await openQuickRanges(wrapper)
    await pill(wrapper, 'Q2 · Apr–Jun').trigger('click')

    expect(lastUpdate(wrapper)).toEqual(['2026-04', '2026-06'])
    expect(wrapper.emitted('choose-range')).toHaveLength(1)
  })

  it('sets a single month in another year', async () => {
    const wrapper = mountPicker()
    await openQuickRanges(wrapper)
    await wrapper.find('button[aria-label="Next year"]').trigger('click')
    await pill(wrapper, 'Mar 27').trigger('click')

    expect(lastUpdate(wrapper)).toEqual(['2027-03', '2027-03'])
  })
})

describe('MonthRangePicker arrows', () => {
  it('steps a quarter by a quarter', async () => {
    const wrapper = mountPicker('2026-04', '2026-06')
    await wrapper.find('button[aria-label="Next period"]').trigger('click')

    expect(lastUpdate(wrapper)).toEqual(['2026-07', '2026-09'])
  })
})

describe('MonthRangePicker dates', () => {
  async function pickDate(wrapper, id, date) {
    const input = wrapper.find(id)
    input.element.value = date
    await input.trigger('change')
  }

  it('shows the first and last day of the range', () => {
    const wrapper = mountPicker('2026-01', '2026-02')
    expect(wrapper.find('#month-range-start').element.value).toBe('2026-01-01')
    expect(wrapper.find('#month-range-end').element.value).toBe('2026-02-28')
  })

  it('takes any day as its whole month, years back', async () => {
    const wrapper = mountPicker()
    await pickDate(wrapper, '#month-range-start', '2009-03-17')
    expect(lastUpdate(wrapper)).toEqual(['2009-03', '2026-12'])
    expect(wrapper.emitted('choose-range')).toBeUndefined()
  })

  it('pulls the other end along to stay within a limit', async () => {
    const wrapper = mountPicker('2026-01', '2026-12', { maxMonths: 24 })
    await pickDate(wrapper, '#month-range-start', '2020-01-01')
    expect(lastUpdate(wrapper)).toEqual(['2020-01', '2021-12'])
  })

  it('ignores a half-typed year and puts the date back on blur', async () => {
    const wrapper = mountPicker()
    await pickDate(wrapper, '#month-range-start', '0020-01-01')
    expect(wrapper.emitted('update:start')).toBeUndefined()

    await wrapper.find('#month-range-start').trigger('blur')
    expect(wrapper.find('#month-range-start').element.value).toBe('2026-01-01')
  })
})

describe('MonthRangePicker year ranges', () => {
  it('sets the range and reports that years were chosen', async () => {
    const yearRanges = [{ label: 'All Years · 2009–2026', start: '2009-01', end: '2026-12' }]
    const wrapper = mountPicker('2026-01', '2026-06', { yearRanges })
    await openQuickRanges(wrapper)
    await pill(wrapper, 'All Years · 2009–2026').trigger('click')

    expect(lastUpdate(wrapper)).toEqual(['2009-01', '2026-12'])
    expect(wrapper.emitted('choose-years')).toHaveLength(1)
    expect(wrapper.emitted('choose-range')).toHaveLength(1)
  })
})
